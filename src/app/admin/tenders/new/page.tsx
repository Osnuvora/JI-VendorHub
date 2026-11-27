import type { Metadata } from "next";

import { PageHeader } from "@/components/shared/page-header";
import { TenderForm } from "@/components/tenders/tender-form";
import { requireAdmin } from "@/lib/auth/dal";
import { listActiveCategories } from "@/server/categories/queries";
import { suggestReferenceNumber } from "@/server/tenders/queries";

export const metadata: Metadata = { title: "New tender" };

export default async function NewTenderPage() {
  await requireAdmin();
  const [categories, referenceNumber] = await Promise.all([listActiveCategories(), suggestReferenceNumber()]);

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        back={{ href: "/admin/tenders", label: "All tenders" }}
        title="New tender"
        description="Save as a draft to review later, or publish straight away for approved vendors."
      />
      <TenderForm
        cancelHref="/admin/tenders"
        categories={categories}
        defaults={{
          title: "",
          referenceNumber,
          description: "",
          categoryId: "",
          specifications: "",
          quantity: "",
          unit: "",
          deliveryLocation: "",
          requiredDeliveryDate: "",
          publicationDate: "",
          bidDeadline: "",
          additionalInstructions: "",
        }}
      />
    </div>
  );
}
