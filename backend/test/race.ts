// End-to-end concurrency, atomicity, idempotency, and payment verification.
// Run after `npm run seed` with the API server running.
import assert from "node:assert/strict";

const BASE = process.env.API_URL ?? `http://localhost:${process.env.PORT ?? 4000}/api`;

type TierCatalog = { tier: string; available: number; ticketIds: number[] };
type Reservation = { id: string; status: string; totalCents: number; ticketIds: number[] };

async function post<T>(path: string, body: unknown, headers: Record<string, string> = {}) {
  const res = await fetch(BASE + path, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
  return { status: res.status, data: (await res.json()) as T };
}

async function getCatalog() {
  const res = await fetch(`${BASE}/tickets`);
  assert.equal(res.status, 200);
  return (await res.json()) as TierCatalog[];
}

// 1. Race condition: more buyers than remaining VIP tickets, all at once.
const opening = await getCatalog();
const vipLeft = opening.find((t) => t.tier === "VIP")!.available;
assert.ok(vipLeft > 0, "No VIP tickets left. Run `npm run seed` and try again.");
const contenders = vipLeft + 30;
const results = await Promise.all(
  Array.from({ length: contenders }, () =>
    post<Reservation>(
      "/reservations",
      { items: [{ tier: "VIP", quantity: 1 }] },
      { "Idempotency-Key": crypto.randomUUID() },
    ),
  ),
);
const won = results.filter((r) => r.status === 201);
const lost = results.filter((r) => r.status === 409);
const statusCounts = results.reduce<Record<number, number>>((acc, r) => {
  acc[r.status] = (acc[r.status] ?? 0) + 1;
  return acc;
}, {});
assert.equal(won.length, vipLeft, `expected ${vipLeft} held, got ${won.length} (statuses: ${JSON.stringify(statusCounts)})`);
assert.equal(lost.length, 30, `expected 30 rejected, got ${lost.length} (statuses: ${JSON.stringify(statusCounts)})`);

const assignedIds = won.flatMap((r) => r.data.ticketIds);
assert.equal(assignedIds.length, vipLeft);
assert.equal(new Set(assignedIds).size, vipLeft, "duplicate ticket IDs assigned!");
console.log(`PASS 1: ${contenders} concurrent buyers -> ${vipLeft} held (unique tickets), 30 rejected`);

// 2. Multi-tier atomicity: ordering sold-out VIP + available FRONT_ROW rolls back everything.
const before = await getCatalog();
const frontBefore = before.find((t) => t.tier === "FRONT_ROW")!.available;
const atomic = await post(
  "/reservations",
  { items: [{ tier: "VIP", quantity: 1 }, { tier: "FRONT_ROW", quantity: 2 }] },
  { "Idempotency-Key": crypto.randomUUID() },
);
assert.equal(atomic.status, 409);
const after = await getCatalog();
const frontAfter = after.find((t) => t.tier === "FRONT_ROW")!.available;
assert.equal(frontAfter, frontBefore, "FRONT_ROW tickets leaked on rolled-back order");
console.log("PASS 2: multi-tier order rolled back atomically");

// 3. Idempotency: same key replays same reservation; different body returns 422.
const idemKey = crypto.randomUUID();
const first = await post<Reservation>("/reservations", { items: [{ tier: "GA", quantity: 2 }] }, { "Idempotency-Key": idemKey });
const replay = await post<Reservation>("/reservations", { items: [{ tier: "GA", quantity: 2 }] }, { "Idempotency-Key": idemKey });
const mismatch = await post("/reservations", { items: [{ tier: "GA", quantity: 3 }] }, { "Idempotency-Key": idemKey });
assert.equal(first.status, 201);
assert.equal(replay.status, 201);
assert.equal(replay.data.id, first.data.id);
assert.deepEqual(replay.data.ticketIds, first.data.ticketIds);
assert.equal(mismatch.status, 422);
console.log("PASS 3: idempotency replay and mismatch guard");

// 4. Simulated payment: confirm stays CONFIRMED on retry; failed payment releases tickets.
const paid = await post<Reservation>(`/reservations/${first.data.id}/pay`, { outcome: "success" });
assert.equal(paid.status, 200);
assert.equal(paid.data.status, "CONFIRMED");
assert.equal(paid.data.ticketIds.length, 2);
const paidRetry = await post<Reservation>(`/reservations/${first.data.id}/pay`, { outcome: "failure" });
assert.equal(paidRetry.status, 200);
assert.equal(paidRetry.data.status, "CONFIRMED");

const failOrder = await post<Reservation>(
  "/reservations",
  { items: [{ tier: "FRONT_ROW", quantity: 3 }] },
  { "Idempotency-Key": crypto.randomUUID() },
);
assert.equal(failOrder.status, 201);
const failed = await post<Reservation>(`/reservations/${failOrder.data.id}/pay`, { outcome: "failure" });
assert.equal(failed.status, 200);
assert.equal(failed.data.status, "FAILED");
assert.equal(failed.data.ticketIds.length, 0);
const finalCatalog = await getCatalog();
assert.equal(finalCatalog.find((t) => t.tier === "FRONT_ROW")!.available, frontBefore);
console.log("PASS 4: payment confirm/idempotency and failure release");

console.log("ALL TESTS PASSED");
