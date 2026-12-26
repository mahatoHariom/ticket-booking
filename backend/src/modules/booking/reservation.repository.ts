import type { Reservation, ReservationStatus } from "@prisma/client";
import type { Db, ReservationView } from "./booking.types";

const withTickets = {
  tickets: { select: { id: true }, orderBy: { id: "asc" as const } },
};

function toView(
  row: Reservation & { tickets: { id: number }[] },
): ReservationView {
  const { tickets, ...rest } = row;
  return { ...rest, ticketIds: tickets.map((ticket) => ticket.id) };
}

type NewReservation = {
  idempotencyKey: string;
  requestHash: string;
  quantity: number;
  totalCents: number;
  expiresAt: Date;
};

export function insertReservation(
  db: Db,
  input: NewReservation,
): Promise<Reservation> {
  return db.reservation.create({ data: input });
}

export function findReservation(db: Db, id: string) {
  return load(db, { id });
}

export function findReservationByKey(db: Db, idempotencyKey: string) {
  return load(db, { idempotencyKey });
}

async function load(
  db: Db,
  where: { id: string } | { idempotencyKey: string },
): Promise<ReservationView | null> {
  const found = await db.reservation.findUnique({
    where,
    include: withTickets,
  });
  return found ? toView(found) : null;
}

/** Conditional updates make status transitions safe to retry and race. */
export async function changeReservation(
  db: Db,
  id: string,
  to: ReservationStatus,
  now: Date,
) {
  const result = await db.reservation.updateMany({
    where: {
      id,
      status: "PENDING",
      expiresAt: to === "EXPIRED" ? { lte: now } : { gt: now },
    },
    data: { status: to },
  });
  return result.count === 1;
}
