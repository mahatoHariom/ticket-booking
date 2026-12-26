import type { Request, Response } from "express";
import { getCatalog, pay, reserve } from "./booking.service";
import { keySchema, orderSchema, paymentSchema } from "./booking.schema";

export async function listTickets(_req: Request, res: Response) {
  res.json(await getCatalog());
}

export async function holdTickets(req: Request, res: Response) {
  const key = keySchema.parse(req.header("Idempotency-Key"));
  const { items } = orderSchema.parse(req.body);
  res.status(201).json(await reserve(key, items));
}

export async function payForTickets(req: Request, res: Response) {
  const { outcome } = paymentSchema.parse(req.body);
  res.json(await pay(String(req.params.id), outcome));
}
