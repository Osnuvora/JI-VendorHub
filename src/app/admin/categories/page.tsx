import type { Metadata } from "next";

import { PageHeader } from "@/components/shared/page-header";
import { requireAdmin } from "@/lib/auth/dal";
import { listCategoriesWithUsage } from "@/server/categories/queries";

import { CategoryManager } from "./category-manager";

export const metadata: Metadata = { title: "Service categories" };

export default async function CategoriesPage() {
  await requireAdmin();
  const categories = await listCategoriesWithUsage();

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader
        title="Service categories"
        description="Categories vendors register under and tenders are classified by. Inactive categories are hidden from new registrations and tenders."
      />
      <CategoryManager
        categories={categories.map((c) => ({
          id: c.id,
          name: c.name,
          description: c.description,
          isActive: c.isActive,
          vendorCount: c._count.vendors,
          tenderCount: c._count.tenders,
        }))}
      />
    </div>
  );
}
