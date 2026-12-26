# StagePass — Ticket Booking

StagePass is a small concert ticket booking app. The frontend is React and TypeScript; the API is Node.js, Express, and TypeScript, backed by PostgreSQL through Prisma.

Guests can browse VIP, Front Row, and General Admission tickets, hold seats for five minutes, and simulate a successful or failed payment. There is no user account system or real payment provider.

Prices are fixed in USD: VIP $100, Front Row $50, and General Admission $10.

## Run locally

You need Node.js 20+ and PostgreSQL. Copy the environment templates and replace the database placeholders in `backend/.env` with your connection details. `DIRECT_URL` is used for Prisma migrations; if `DATABASE_URL` uses a pooler, include `pgbouncer=true`.

```bash
cp backend/.env.template backend/.env
cp frontend/.env.template frontend/.env
```

Start the API:

```bash
cd backend
npm install
npx prisma generate
npm run db:deploy
npm run seed
npm run dev
```

In another terminal, start the frontend:

```bash
cd frontend
npm install
npm run dev
```

Open <http://localhost:3000>. The API defaults to <http://localhost:4000>. If you change `PORT`, update `NEXT_PUBLIC_API_URL` in `frontend/.env` too.

The seed command resets inventory to 20 VIP, 50 Front Row, and 200 General Admission tickets. Run it only when you want to reset the database.

## API

| Action                                            | Endpoint                                                                                       |
| ------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| List ticket tiers, counts, and available seat IDs | `GET /api/tickets`                                                                             |
| Hold tickets for five minutes                     | `POST /api/reservations` with an `Idempotency-Key` header                                      |
| Simulate payment                                  | `POST /api/reservations/:id/pay` with `{ "outcome": "success" }` or `{ "outcome": "failure" }` |

An order can include one to three tiers, with one to ten tickets per tier. A reservation is all-or-nothing. Repeating an idempotency key with the same order returns the original reservation; reusing it with a different order returns `422`. A successful payment confirms the tickets. A failed or expired hold releases them. Repeating a payment request does not change a completed reservation.

## Booking consistency

Each ticket is stored as a row with `AVAILABLE`, `HELD`, or `SOLD` status. A reservation uses a Prisma transaction at PostgreSQL's serializable isolation level. For each tier, the API reads candidate ticket IDs, then conditionally updates only tickets that are still available or have an expired hold. If another transaction changed those rows, the booking is retried or rejected. If any tier cannot be fully claimed, the transaction rolls back the whole order.

Tiers are processed in a stable order to keep concurrent updates predictable. The idempotency key has a unique database constraint, and the request hash prevents the same key from being reused for a different order.

The API host clock is used to calculate and compare hold expiry, so production instances need synchronized clocks (for example, NTP). A successful payment updates the reservation and its tickets in one transaction; if any ticket's hold has expired, the confirmation is rolled back.

## Design notes

This repository is a single-region implementation, not a highly available deployment. The assignment's four-nines availability target would require a multi-AZ PostgreSQL primary with failover, backups, monitoring, and tested recovery. Writes should still go through one primary so two regions cannot sell the same ticket independently.

At the stated scale of about one million daily users and 50,000 concurrent users, most traffic is expected to be catalog reads. The API has a one-second in-process catalog cache; production would likely use a shared cache or CDN for catalog data and a connection pooler in front of PostgreSQL. Checkout writes remain on the primary. Serializable transactions may need retries under heavy contention, so a queue could be added for a high-demand on-sale.

The booking p95 target is under 500 ms, but this project does not include load testing or claim that target is met. Transactions are short and do not call an external payment service. Production performance would need to be measured under realistic load.

## Checks

With the API running and a freshly seeded database, run the concurrency and booking integration check:

```bash
cd backend
npm run test:race
```

The script tests competing buyers for the remaining VIP tickets, all-or-nothing multi-tier orders, idempotency, and payment outcomes. It resets no data itself, but it should be run against a test database because it books tickets.

## Project layout

```text
backend/src/modules/booking/  booking service, validation, HTTP handlers, Prisma repositories
backend/prisma/               schema, migration, and seed data
backend/test/race.ts          booking concurrency integration check
frontend/features/booking/    catalog, cart, hold timer, and checkout UI
```
