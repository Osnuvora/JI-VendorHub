import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { requireAdmin } from "@/lib/auth/dal";
import { pluralDays } from "@/lib/bidding";
import { pktDateString } from "@/lib/datetime";
import { db } from "@/lib/db";
import { formatQuantity } from "@/lib/format";
import { formatPKR } from "@/lib/money";
import { getDbNow } from "@/server/clock";
import { suggestedCompletionDate } from "@/server/work-orders/service";

import { WorkOrderForm } from "./work-order-form";

export const metadata: Metadata = { title: "New work order" };

export default async function NewWorkOrderPage({ params }: PageProps<"/admin/tenders/[id]/work-order">) {
  await requireAdmin();
  const { id } = await params;

  const tender = await db.tender.findUnique({
    where: { id },
    select: {
      id: true,
      status: true,
      archivedAt: true,
      title: true,
      referenceNumber: true,
      quantity: true,
      unit: true,
      deliveryLocation: true,
      award: {
        select: {
          workOrder: { select: { id: true } },
          vendor: { select: { businessName: true } },
          bidVersion: { select: { versionNumber: true, totalPrice: true, materialDescription: true, brandSpecification: true, deliveryDays: true } },
        },
      },
    },
  });
  if (!tender) notFound();
  if (tender.award?.workOrder) redirect(`/admin/work-orders/${tender.award.workOrder.id}`);
  if (tender.status !== "AWARDED" || !tender.award || tender.archivedAt) redirect(`/admin/tenders/${id}`);

  const now = await getDbNow();
  const v = tender.award.bidVersion;

  return (
    <>
      <PageHeader
        back={{ href: `/admin/tenders/${id}`, label: tender.referenceNumber }}
        title="Issue work order"
        description={`${tender.title} · awarded to ${tender.award.vendor.businessName}`}
      />
      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <WorkOrderForm
          tenderId={id}
          minDate={pktDateString(now)}
          defaults={{ requiredCompletionDate: suggestedCompletionDate(v.deliveryDays, now), workInstructions: "", adminNotes: "" }}
        />
        <SectionCard title="Agreed terms" description={`From the awarded bid (version ${v.versionNumber}). Saved as a snapshot.`}>
          <dl className="space-y-4 text-sm">
            <div>
              <dt className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Vendor</dt>
              <dd className="mt-1 font-medium">{tender.award.vendor.businessName}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Awarded price</dt>
              <dd className="mt-1 text-xl font-semibold tabular">{formatPKR(v.totalPrice.toFixed(2))}</dd>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <dt className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Quantity</dt>
                <dd className="mt-1 tabular">{formatQuantity(tender.quantity.toString())} {tender.unit}</dd>
              </div>
              <div>
                <dt className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Delivery duration</dt>
                <dd className="mt-1">{pluralDays(v.deliveryDays)}</dd>
              </div>
            </div>
            <div>
              <dt className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Material / quality</dt>
              <dd className="mt-1 leading-relaxed whitespace-pre-line">{v.materialDescription}</dd>
              {v.brandSpecification ? <dd className="mt-1 text-muted-foreground">Brand: {v.brandSpecification}</dd> : null}
            </div>
            <div>
              <dt className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Delivery location</dt>
              <dd className="mt-1">{tender.deliveryLocation}</dd>
            </div>
          </dl>
        </SectionCard>
      </div>
    </>
  );
}
