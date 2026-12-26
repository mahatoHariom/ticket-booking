import { z } from "zod";

export const env = z
  .object({
    PORT: z.coerce.number().default(4000),
    WEB_ORIGIN: z.string().url().default("http://localhost:3000"),
    DATABASE_URL: z.string().min(1),
  })
  .parse(process.env);
