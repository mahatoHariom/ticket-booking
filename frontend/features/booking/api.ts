import { apiClient } from "../../lib/api-client";
import type { Item, Outcome, Reservation, Tier } from "./types";

const post = (body: unknown, headers: Record<string, string> = {}): RequestInit =>
  ({ method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) });

export const bookingApi = {
  tickets: () => apiClient<Tier[]>("/tickets"),
  reserve: (v: { items: Item[]; key: string }) =>
    apiClient<Reservation>("/reservations", post({ items: v.items }, { "Idempotency-Key": v.key })),
  pay: (v: { id: string; outcome: Outcome }) =>
    apiClient<Reservation>(`/reservations/${v.id}/pay`, post({ outcome: v.outcome })),
};
