import "server-only";

import path from "node:path";

import { z } from "zod";

const schema = z.object({
  DATABASE_URL: z
    .string({ error: "DATABASE_URL is not set. Copy .env.example to .env." })
    .min(1, "DATABASE_URL is not set. Copy .env.example to .env."),
  UPLOAD_DIR: z.string().default("./storage/uploads"),
  MAX_UPLOAD_MB: z.coerce.number().int().min(1).max(50).default(10),
  /** When "true", vendors can see their own rating scores (never the admin comment). */
  VENDOR_RATINGS_VISIBLE: z
    .string()
    .optional()
    .transform((v) => v?.trim().toLowerCase() === "true"),
  /** Bearer secret for the tender-closure cron endpoint. Unset = endpoint disabled. */
  CRON_SECRET: z
    .string()
    .optional()
    .transform((s) => (s && s.trim() ? s.trim() : undefined))
    .refine((s) => s === undefined || s.length >= 32, "CRON_SECRET must be at least 32 characters."),
});

function loadEnv() {
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    const message = parsed.error.issues.map((i) => i.message).join("; ");
    throw new Error(`Invalid server environment: ${message}`);
  }
  const env = parsed.data;
  return {
    ...env,
    UPLOAD_DIR: path.resolve(/* turbopackIgnore: true */ process.cwd(), env.UPLOAD_DIR),
    MAX_UPLOAD_BYTES: env.MAX_UPLOAD_MB * 1024 * 1024,
  };
}

/** Server-only environment. Never import this from a Client Component. */
export const serverEnv = loadEnv();
