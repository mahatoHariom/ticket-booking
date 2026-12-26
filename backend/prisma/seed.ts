import { PrismaClient, type Tier } from "@prisma/client";

const db = new PrismaClient();
const stock: [Tier, number][] = [
  ["VIP", 20],
  ["FRONT_ROW", 50],
  ["GA", 200],
];

// Tickets reference reservations, so clear seats before orders.
await db.ticket.deleteMany();
await db.reservation.deleteMany();
await db.ticket.createMany({
  data: stock.flatMap(([tier, count]) => Array.from({ length: count }, () => ({ tier }))),
});

console.log("Seeded 20 VIP, 50 Front Row, 200 GA");
await db.$disconnect();
