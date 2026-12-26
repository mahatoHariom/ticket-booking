# StagePass — concert ticket booking

A small concert checkout: a React + TypeScript UI and a Node.js + TypeScript API. Guests browse VIP, Front Row, and General Admission seats, hold one or more tiers, and complete a simulated payment. Two buyers cannot be given the same seat.

Prices are fixed in USD: VIP $100, Front Row $50, General Admission $10. There is no account system. Payment is simulated (success or failure) and never calls a real provider.

## Run

Requires Node.js 20+ and Postgres. `backend/.env` and `frontend/.env` are already set for this project. For a fresh checkout, copy the examples and point `DATABASE_URL` and `DIRECT_URL` at your database. Prisma uses `DIRECT_URL` for migrations. If `DATABASE_URL` goes through a pooler, add `pgbouncer=true` so booking transactions still work.

```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
```

Backend:

```bash
cd backend
npm install
npx prisma generate
npm run db:deploy
npm run seed
npm run dev
```

Frontend, in a second terminal:

```bash
cd frontend
npm install
npm run dev
```

Open http://localhost:3000. The API defaults to http://localhost:4000 (`GET /health`, catalog and booking under `/api`). If you change `PORT` in `backend/.env`, set `NEXT_PUBLIC_API_URL` in `frontend/.env` to the same host and restart the frontend.

Reset inventory any time with `npm run seed` from `backend` (20 VIP, 50 Front Row, 200 GA).

### Concurrency check

With the API running and a freshly seeded database:

```bash
cd backend
npm run test:race
```

The script fires more VIP buyers than there are VIP seats, checks that a mixed order rolls back when one tier is short, checks idempotent retries, and checks that a failed payment returns seats.

## What the app does

| Action                                               | API                                                                           |
| ---------------------------------------------------- | ----------------------------------------------------------------------------- |
| List tiers, remaining counts, and available seat ids | `GET /api/tickets`                                                            |
| Hold seats for 5 minutes                             | `POST /api/reservations` with header `Idempotency-Key`                        |
| Simulate payment                                     | `POST /api/reservations/:id/pay` with `{ "outcome": "success" \| "failure" }` |

An order is one to three tiers, 1–10 seats each, all or nothing. The same `Idempotency-Key` returns the original hold. The same key with a different order is rejected (422). Confirming a hold marks those seats sold. A failed or expired hold puts them back. Paying again after a decision does not change it.

The UI shows every available seat id, quantities per tier, a 5-minute hold timer, and prices in USD. The show time is stored in UTC and formatted in the visitor's local timezone.

## How double-booking is prevented

Each seat is its own `Ticket` row (`AVAILABLE`, `HELD`, or `SOLD`). A booking runs in a Prisma interactive transaction at PostgreSQL's serializable isolation level. For each tier, it reads a bounded set of eligible seat ids and uses a conditional Prisma `updateMany` to claim only rows that are still `AVAILABLE` or have an expired hold. Competing transactions cannot both commit a claim for the same row: PostgreSQL either observes the conditional update conflict or aborts a transaction with a serialization error. Serialization failures are retried a small, bounded number of times.

If fewer rows are claimed than requested, the service throws and the transaction rolls back, including seats already claimed for another tier in that order. Tiers are processed in a stable alphabetical order (`FRONT_ROW`, `GA`, `VIP`) to keep lock acquisition predictable.

Hold expiry is computed by the API when creating the reservation, and the same clock value is used in the ticket and reservation predicates. API hosts therefore need synchronized system clocks (for example, via NTP). A held seat whose `heldUntil` has passed is treated as free and can be claimed again. Confirming a sale only updates rows whose hold is still in the future. If that count does not match the reservation, the confirmation is rolled back.

The `Idempotency-Key` column is unique. Two identical retries cannot insert two holds. The loser of that race waits until the winner's row is visible and returns it. The stored request hash rejects a reused key that does not match the original order.

The concurrency comments and Prisma conditional updates live in `backend/src/modules/booking/ticket.repository.ts`; transaction isolation and bounded retries are in `backend/src/modules/booking/booking.service.ts`.

## Decisions and trade-offs

**One row per seat, not a remaining-count column.** The assignment asks the UI to show the available tickets, and a row per seat makes "this exact seat was given to one buyer" a database constraint. A counter would be a smaller write at very large inventory, but then the system still has to allocate distinct seats safely. Inventory here is hundreds of seats, so the extra rows are cheap.

**Hold, then pay.** The seat lock is not held for the whole time the guest is thinking. The transaction only lasts for the claim. The 5-minute hold is data (`heldUntil`), so a crashed API process does not leak locks. The cost is that a buyer who walks away blocks those seats until the timer, and a payment that lands after expiry is rejected.

**Serializable claims over raw locking SQL.** Prisma's ORM API does not expose `SKIP LOCKED`. Conditional updates at serializable isolation provide a clear ORM-only correctness boundary, at the cost of retrying transactions under heavy contention. Retries are bounded; if contention remains high, the client receives a conflict and can retry with a new idempotency key.

**Idempotency keys from the browser.** A refresh or a timeout during checkout must not book a second set of seats. The key is remembered for retries of the same cart and dropped when the cart changes. This is not authentication. Anyone with the key can replay that hold. That is fine for this exercise and would sit behind a real session in production.

**Catalog cached for 1 second in the API process.** Seat claims are always read from Postgres. The list endpoint can be up to a second stale, and the cache is cleared in the process that just wrote. The UI also refetches every 5 seconds and disables checkout when the selected quantity is above the latest count. The server is still the authority: the UI check is only there to fail fast.

**Money in integer cents.** Prices never go through floating-point arithmetic. The UI formats cents as USD.

**No auth and no real payments.** Both are out of scope. Users are anonymous guests. Success and failure are buttons that hit the same payment endpoint.

## Availability, scale, and latency

These are the design targets from the brief. This repo runs as a single API process and a single Postgres database. It does not deploy multi-region infrastructure.

**99.99% availability.** The API process holds no booking state, so it can be restarted and scaled behind a load balancer with a health check (`GET /health` checks the database through Prisma). Postgres would be multi-AZ with a standby and automatic failover. Seat claims stay on one primary: two regions both selling the same seat would recreate the double-booking problem. Catalog reads can be served from a short-TTL cache close to users. A regional failover promotes the standby and points the API at it. Idempotency keys make client retries safe during that failover. Backups with point-in-time recovery cover data loss, which is separate from the uptime target. Four nines allows about 52 minutes of downtime a year, which this primary-plus-standby setup is aimed at. Active-active writes are intentionally not part of the design.

**About 1,000,000 daily active users and 50,000 concurrent users.** Almost all of that traffic is people refreshing the catalog. Cache tier counts (and, if the UI still needs them, seat ids) in Redis or at the CDN with a one-second TTL, and keep Postgres for the claim path. Fifty thousand people browsing is not fifty thousand open transactions. Checkout writes still converge on the primary, and serializable isolation can generate retries during a hot on-sale. A connection pooler sits in front of Postgres so 50,000 HTTP connections do not become 50,000 database sessions. If a drop is hotter than the primary can handle, put a queue in front of that tier and give the UI a "you're in line" state. That queue is not built here; the schema does not have to change to add it.

**Booking p95 under 500ms.** The write path is one transaction: insert the reservation, then read candidates and perform one conditional update per tier (at most three). No payment network call is on that path. Expiry is included in the same database predicates, not handled by a background sweep that the request waits for. The idempotent retry is a single unique lookup. Long transactions and repeated serialization retries can exceed the latency target, so production would need load testing and possibly a queue during high-contention on-sales. The hold is committed first; simulated payment is a second short transaction. At this inventory size the candidate query uses the `(tier, status)` index. A partial index on free seats would be the next step if the table grew into the millions.

## Layout

```
backend/src/modules/booking   HTTP, validation, Prisma repositories, hold/pay transactions
backend/prisma                schema, migration, seed
backend/test/race.ts          concurrent booking check
frontend/features/booking     catalog, cart, hold timer, simulated checkout
```
