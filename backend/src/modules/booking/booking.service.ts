import { Prisma } from "@prisma/client";
import { cached } from "../../lib/cache";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../lib/errors";
import { PRICES, TIER_LABELS } from "./booking.types";
import type { Item, ReservationView, TierName } from "./booking.types";
import {
  changeReservation,
  findReservation,
  findReservationByKey,
  insertReservation,
} from "./reservation.repository";
import {
  holdTickets,
  listTickets,
  releaseTickets,
  sellTickets,
} from "./ticket.repository";

const HOLD_MS = 5 * 60_000;
const MAX_TRANSACTION_ATTEMPTS = 5;
const TX = {
  maxWait: 15_000,
  timeout: 15_000,
  isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
};

class RetryableClaimError extends Error {}

/**
 * Double-booking is prevented by conditional Prisma updates in serializable
 * transactions. A repeated Idempotency-Key returns the first hold.
 */
const catalogCache = cached(1000, loadCatalog);

export function getCatalog() {
  return catalogCache.get();
}

async function loadCatalog() {
  const rows = await listTickets(prisma, new Date());
  const byTier = new Map<TierName, { total: number; ticketIds: number[] }>();
  for (const tier of Object.keys(PRICES) as TierName[])
    byTier.set(tier, { total: 0, ticketIds: [] });

  for (const ticket of rows) {
    const tier = byTier.get(ticket.tier)!;
    tier.total++;
    if (ticket.isAvailable) tier.ticketIds.push(ticket.id);
  }

  return (Object.keys(PRICES) as TierName[]).map((tier) => {
    const inventory = byTier.get(tier)!;
    return {
      tier,
      priceCents: PRICES[tier],
      total: inventory.total,
      available: inventory.ticketIds.length,
      ticketIds: inventory.ticketIds,
    };
  });
}

export async function reserve(
  key: string,
  items: Item[],
): Promise<ReservationView> {
  // Process tiers in a stable order to keep concurrent updates predictable.
  const ordered = [...items].sort((a, b) => a.tier.localeCompare(b.tier));
  const requestHash = JSON.stringify(
    ordered.map((item) => [item.tier, item.quantity]),
  );
  const existing = await replay(key, requestHash);
  if (existing) return existing;

  for (let attempt = 0; attempt < MAX_TRANSACTION_ATTEMPTS; attempt++) {
    try {
      const created = await createHold(key, requestHash, ordered);
      catalogCache.clear();
      return created;
    } catch (error) {
      if (isUniqueConflict(error)) {
        const winner = await waitForReplay(key, requestHash);
        if (winner) return winner;
      } else if (
        !isSerializationConflict(error) &&
        !(error instanceof RetryableClaimError)
      ) {
        throw error;
      }

      if (attempt < MAX_TRANSACTION_ATTEMPTS - 1) {
        await new Promise((resolve) => setTimeout(resolve, 10 * (attempt + 1)));
      }
    }
  }
  throw new AppError(409, "Could not reserve tickets. Please retry.");
}

/** Safe to retry: a finished reservation is returned unchanged. */
export async function pay(
  id: string,
  outcome: "success" | "failure",
): Promise<ReservationView> {
  const result = await prisma.$transaction(async (tx) => {
    const now = new Date();
    const next = outcome === "success" ? "CONFIRMED" : "FAILED";
    const moved = await changeReservation(tx, id, next, now);

    if (moved && next === "FAILED") await releaseTickets(tx, id);
    if (moved && next === "CONFIRMED") {
      const held = await findReservation(tx, id);
      if (!held) throw new AppError(404, "Reservation not found");
      // sellTickets skips seats whose hold already lapsed. Abort so those seats are not confirmed.
      if ((await sellTickets(tx, id, now)) !== held.quantity)
        throw new AppError(409, "Your hold expired");
    }

    const current = await findReservation(tx, id);
    if (!current) throw new AppError(404, "Reservation not found");
    if (
      current.status === "PENDING" &&
      (await changeReservation(tx, id, "EXPIRED", now))
    ) {
      await releaseTickets(tx, id);
      return { ...current, status: "EXPIRED" as const, ticketIds: [] };
    }
    return current;
  }, TX);

  catalogCache.clear();
  return result;
}

function createHold(key: string, requestHash: string, ordered: Item[]) {
  return prisma.$transaction(async (tx) => {
    const now = new Date();
    const reservation = await insertReservation(tx, {
      idempotencyKey: key,
      requestHash,
      expiresAt: new Date(now.getTime() + HOLD_MS),
      quantity: ordered.reduce((sum, item) => sum + item.quantity, 0),
      totalCents: ordered.reduce(
        (sum, item) => sum + item.quantity * PRICES[item.tier],
        0,
      ),
    });

    const ticketIds: number[] = [];
    for (const { tier, quantity } of ordered) {
      const claim = await holdTickets(
        tx,
        tier,
        quantity,
        reservation.id,
        reservation.expiresAt,
        now,
      );

      if (claim.status === "retry") throw new RetryableClaimError();
      if (claim.status === "unavailable") {
        // One short tier rolls the whole order back, including earlier claims.
        throw new AppError(409, `Not enough ${TIER_LABELS[tier]} tickets left`);
      }
      ticketIds.push(...claim.ticketIds);
    }
    ticketIds.sort((a, b) => a - b);
    return { ...reservation, ticketIds };
  }, TX);
}

async function replay(key: string, requestHash: string) {
  const found = await findReservationByKey(prisma, key);
  if (found && found.requestHash !== requestHash)
    throw new AppError(422, "This key was used for a different order");
  return found;
}

/** The unique-key error can arrive before the winner commits. If the row never appears, that attempt rolled back. */
async function waitForReplay(key: string, requestHash: string) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const winner = await replay(key, requestHash);
    if (winner) return winner;
    await new Promise((resolve) => setTimeout(resolve, 40 * (attempt + 1)));
  }
  return null;
}

function isUniqueConflict(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2002"
  );
}

function isSerializationConflict(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2034"
  );
}
