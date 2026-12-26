import type { Db, TierName } from "./booking.types";

type TicketClaim =
  | { status: "unavailable" }
  | { status: "retry" }
  | { status: "held"; ticketIds: number[] };

export async function listTickets(db: Db, now: Date) {
  const tickets = await db.ticket.findMany({
    orderBy: { id: "asc" },
    select: { id: true, tier: true, status: true, heldUntil: true },
  });

  return tickets.map(({ id, tier, status, heldUntil }) => ({
    id,
    tier,
    isAvailable:
      status === "AVAILABLE" ||
      (status === "HELD" && heldUntil !== null && heldUntil <= now),
  }));
}

/**
 * Claims are conditional and run inside a serializable transaction. If another
 * transaction changes a candidate after the read, the update either claims no
 * longer-eligible row or PostgreSQL aborts one transaction for a safe retry.
 */
export async function holdTickets(
  db: Db,
  tier: TierName,
  quantity: number,
  reservationId: string,
  until: Date,
  now: Date,
): Promise<TicketClaim> {
  const candidates = await db.ticket.findMany({
    where: {
      tier,
      OR: [
        { status: "AVAILABLE" },
        { status: "HELD", heldUntil: { lte: now } },
      ],
    },
    orderBy: { id: "asc" },
    take: quantity,
    select: { id: true },
  });

  if (candidates.length < quantity) return { status: "unavailable" } as const;

  const ids = candidates.map(({ id }) => id);
  const claimed = await db.ticket.updateMany({
    where: {
      id: { in: ids },
      tier,
      OR: [
        { status: "AVAILABLE" },
        { status: "HELD", heldUntil: { lte: now } },
      ],
    },
    data: { status: "HELD", reservationId, heldUntil: until },
  });

  return claimed.count === quantity
    ? ({ status: "held", ticketIds: ids } as const)
    : ({ status: "retry" } as const);
}

/** Mark seats sold only while their hold is still in the future. */
export async function sellTickets(db: Db, reservationId: string, now: Date) {
  const result = await db.ticket.updateMany({
    where: { reservationId, status: "HELD", heldUntil: { gt: now } },
    data: { status: "SOLD", heldUntil: null },
  });
  return result.count;
}

export function releaseTickets(db: Db, reservationId: string) {
  return db.ticket.updateMany({
    where: { reservationId, status: "HELD" },
    data: { status: "AVAILABLE", heldUntil: null, reservationId: null },
  });
}
