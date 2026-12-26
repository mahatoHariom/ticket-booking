import { z } from "zod";

export const orderSchema = z.object({
  items: z
    .array(
      z.object({
        tier: z.enum(["VIP", "FRONT_ROW", "GA"]),
        quantity: z.number().int().min(1, "Quantity must be at least 1").max(10, "Maximum 10 tickets per tier"),
      }),
    )
    .min(1, "Select at least one ticket")
    .max(3)
    .refine((a) => new Set(a.map((i) => i.tier)).size === a.length, "Duplicate tier in order"),
});

export const paymentSchema = z.object({
  outcome: z.enum(["success", "failure"]),
});

export const keySchema = z
  .string({ required_error: "Idempotency-Key header is required" })
  .min(8, "Idempotency-Key must be at least 8 characters")
  .max(100, "Idempotency-Key must be at most 100 characters");
