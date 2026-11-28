import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { PageHeader } from "@/components/shared/page-header";
import { TenderStatusBadge } from "@/components/shared/status-badge";
import { TenderForm } from "@/components/tenders/tender-form";
import { requireAdmin } from "@/lib/auth/dal";
import { toLocalDateInput, toLocalDateTimeInput } from "@/lib/datetime";
import { editBlockReason } from "@/lib/tender-lifecycle";
import { listActiveCategories } from "@/server/categories/queries";
import { getDbNow } from "@/server/clock";
import { ensureDueTendersClosed } from "@/server/tenders/closure";
import { getTenderForAdmin } from "@/server/tenders/queries";

export const metadata: Metadata = { title: "Edit tender" };

export default async function EditTenderPage({ params }: PageProps<"/admin/tenders/[id]/edit">) {
  await requireAdmin();
  const { id } = await params;
  await ensureDueTendersClosed();
  const [tender, active, now] = await Promise.all([getTenderForAdmin(id), listActiveCategories(), getDbNow()]);
  if (!tender) notFound();
  const blocked = editBlockReason({
    status: tender.status,
    archived: tender.archivedAt !== null,
    deadlinePassed: tender.bidDeadline !== null && tender.bidDeadline <= now,
  });
  if (blocked) redirect(`/admin/tenders/${id}`);
  const published = tender.status === "PUBLISHED";

  const categories = active.some((c) => c.id === tender.category.id)
    ? active
    : [...active, { id: tender.category.id, name: `${tender.category.name} (inactive)`, description: null }];

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        back={{ href: `/admin/tenders/${id}`, label: tender.referenceNumber }}
        eyebrow={<TenderStatusBadge status={tender.status} />}
        title={published ? "Edit published tender" : "Edit draft tender"}
      />
      <TenderForm
        tenderId={tender.id}
        cancelHref={`/admin/tenders/${id}`}
        stage={published ? "published" : "draft"}
        bidCount={tender._count.bids}
        categories={categories}
        defaults={{
          title: tender.title,
          referenceNumber: tender.referenceNumber,
          description: tender.description,
          categoryId: tender.category.id,
          specifications: tender.specifications,
          quantity: tender.quantity,
          unit: tender.unit,
          deliveryLocation: tender.deliveryLocation,
          requiredDeliveryDate: toLocalDateInput(tender.requiredDeliveryDate),
          publicationDate: toLocalDateTimeInput(tender.publicationDate),
          bidDeadline: toLocalDateTimeInput(tender.bidDeadline),
          additionalInstructions: tender.additionalInstructions ?? "",
        }}
      />
    </div>
  );
}
