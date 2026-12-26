import cors from "cors";
import express from "express";
import { env } from "./config/env";
import { prisma } from "./lib/prisma";
import { errorHandler } from "./middleware/error-handler";
import { bookingRoutes } from "./modules/booking/booking.routes";

export const app = express();

app.use(cors({ origin: env.WEB_ORIGIN }), express.json({ limit: "10kb" }));

app.get("/health", async (_req, res) => {
  await prisma.ticket.count();
  res.json({ ok: true });
});

app.use("/api", bookingRoutes());
app.use(errorHandler);
