/**
 * Seeds reference data only (service categories). Safe to run repeatedly.
 * Does NOT create any user accounts — use `npm run admin:create` for that.
 *
 *   npx prisma db seed
 */
import "dotenv/config";

import { PrismaPg } from "@prisma/adapter-pg";

import { PrismaClient } from "../src/generated/prisma/client";

const CATEGORIES: { name: string; slug: string; description: string }[] = [
  { name: "Printing", slug: "printing", description: "Offset and digital printing of posters, pamphlets and banners" },
  { name: "Panaflex", slug: "panaflex", description: "Panaflex sheets, hoardings and signboards" },
  { name: "Flex Printing", slug: "flex-printing", description: "Large-format flex and vinyl printing" },
  { name: "Installation", slug: "installation", description: "On-site installation of banners, hoardings and structures" },
  { name: "Fitting", slug: "fitting", description: "Frame fitting, mounting and fabrication work" },
  { name: "Stationery", slug: "stationery", description: "Office and event stationery supplies" },
  { name: "Event Supplies", slug: "event-supplies", description: "Stage, sound, seating and event logistics" },
  { name: "Other", slug: "other", description: "Services not covered by other categories" },
];

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set.");
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });

  try {
    for (const [index, c] of CATEGORIES.entries()) {
      await db.serviceCategory.upsert({
        where: { slug: c.slug },
        update: {},
        create: { ...c, sortOrder: (index + 1) * 10 },
      });
    }
    console.log(`Seeded ${CATEGORIES.length} service categories.`);
  } finally {
    await db.$disconnect();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
