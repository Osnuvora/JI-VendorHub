import "server-only";

import { db } from "@/lib/db";

export type CategoryOption = { id: string; name: string; description: string | null };

/** Active categories for public registration and tender forms. */
export async function listActiveCategories(): Promise<CategoryOption[]> {
  return db.serviceCategory.findMany({
    where: { isActive: true },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    select: { id: true, name: true, description: true },
  });
}

/** Admin-only: all categories with usage counts. Caller must authorise. */
export async function listCategoriesWithUsage() {
  return db.serviceCategory.findMany({
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    select: {
      id: true,
      name: true,
      description: true,
      isActive: true,
      _count: { select: { vendors: true, tenders: true } },
    },
  });
}
