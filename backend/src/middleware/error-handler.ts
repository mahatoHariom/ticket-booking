import { Prisma } from "@prisma/client";
import type { ErrorRequestHandler } from "express";
import { ZodError } from "zod";
import { AppError } from "../lib/errors";

export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof SyntaxError && "status" in err && err.status === 400) {
    res.status(400).json({ error: "Invalid JSON body" });
    return;
  }
  if (err instanceof ZodError) {
    const message = err.issues[0]?.message || "Invalid request";
    res.status(400).json({ error: message });
    return;
  }
  if (err instanceof AppError) {
    res.status(err.status).json({ error: err.message });
    return;
  }
  if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
    res.status(409).json({ error: "This request conflicted with another booking. Please retry." });
    return;
  }
  if (err instanceof Prisma.PrismaClientKnownRequestError && (err.code === "P2024" || err.code === "P2028")) {
    res.status(503).json({ error: "Server is busy. Please try again." });
    return;
  }
  console.error(err);
  res.status(500).json({ error: "Something went wrong. Please try again." });
};
