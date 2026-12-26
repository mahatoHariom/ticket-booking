export type TierName = "VIP" | "FRONT_ROW" | "GA";
export type Tier = {
  tier: TierName;
  priceCents: number;
  total: number;
  available: number;
  ticketIds: number[];
};
export type Item = { tier: TierName; quantity: number };
export type Cart = Partial<Record<TierName, number>>;
export type ReservationStatus = "PENDING" | "CONFIRMED" | "FAILED" | "EXPIRED";
export type Reservation = {
  id: string;
  status: ReservationStatus;
  quantity: number;
  totalCents: number;
  expiresAt: string;
  ticketIds: number[];
};
export type Outcome = "success" | "failure";

export const TIER_NAMES: Record<TierName, string> = {
  VIP: "VIP",
  FRONT_ROW: "Front Row",
  GA: "General Admission",
};

export const TIER_DESCRIPTIONS: Record<TierName, string> = {
  VIP: "Priority entry, backstage lounge & exclusive merch",
  FRONT_ROW: "Reserved seating directly in front of the stage",
  GA: "Standing floor access with full stage view",
};

export const TIER_BADGES: Record<TierName, string> = {
  VIP: "Best Experience",
  FRONT_ROW: "Closest View",
  GA: "Standard",
};
