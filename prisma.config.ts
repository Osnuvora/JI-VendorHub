import "dotenv/config";
import { defineConfig } from "prisma/config";

/**
 * Prisma CLI configuration (migrations, generate, studio).
 *
 * Migrations must use a DIRECT (non-pooled) connection. On Neon this is the
 * connection string WITHOUT "-pooler" in the host name. The running app uses
 * the pooled DATABASE_URL via the pg driver adapter (see src/lib/db).
 */
export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    url: process.env.DIRECT_URL ?? process.env.DATABASE_URL ?? "",
    // Optional: only needed when the database user cannot create databases.
    shadowDatabaseUrl: process.env.SHADOW_DATABASE_URL || undefined,
  },
});
