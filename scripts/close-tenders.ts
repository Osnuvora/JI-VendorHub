/**
 * Close every published tender whose bid deadline has passed.
 *
 *   npm run tenders:close
 *
 * Idempotent: running it repeatedly has no further effect. Useful for local
 * testing and as a scheduled job on hosts that can run commands (e.g. a
 * system cron entry) instead of calling the HTTP endpoint.
 */
import "dotenv/config";

import { PrismaPg } from "@prisma/adapter-pg";

import { PrismaClient } from "../src/generated/prisma/client";
import { closeDueTenders } from "../src/server/tenders/closure-core";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set.");
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
  try {
    const { closed } = await closeDueTenders(db);
    console.log(closed.length ? `Closed ${closed.length} tender(s): ${closed.map((t) => t.referenceNumber).join(", ")}` : "No tenders due for closure.");
  } finally {
    await db.$disconnect();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
