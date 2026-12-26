import type { Prisma, PrismaClient, ReservationStatus } from "@prisma/client";

/** The app client, or the client handed to a transaction. */
export type Db = PrismaClient | Prisma.TransactionClient;
/** Prices are integer cents so checkout never uses floating-point money. */
export const PRICES = { VIP: 10_000, FRONT_ROW: 5_000, GA: 1_000 } as const;
export const TIER_LABELS = {
  VIP: "VIP",
  FRONT_ROW: "Front Row",
  GA: "General Admission",
} as const;
export type TierName = keyof typeof PRICES;
export type Item = { tier: TierName; quantity: number };
export type ReservationView = {
  id: string;
  idempotencyKey: string;
  requestHash: string;
  status: ReservationStatus;
  quantity: number;
  totalCents: number;
  expiresAt: Date;
  createdAt: Date;
  ticketIds: number[];
};
