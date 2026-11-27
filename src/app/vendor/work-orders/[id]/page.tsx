import { Star } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { PageHeader } from "@/components/shared/page-header";
import { DetailList, SectionCard } from "@/components/shared/section-card";
import { WorkOrderStatusBadge } from "@/components/shared/status-badge";
import { Progress } from "@/components/ui/progress";
import { ScoreRow } from "@/components/work-orders/rating-display";
import { UpdateTimeline } from "@/components/work-orders/update-timeline";
import { requireVendor } from "@/lib/auth/dal";
import { pluralDays } from "@/lib/bidding";
import { formatDate, formatDateTime, pktDateString } from "@/lib/datetime";
import { serverEnv } from "@/lib/env";
import { formatQuantity } from "@/lib/format";
import { formatPKR } from "@/lib/money";
import { vendorCanReport, vendorCanRespond } from "@/lib/work-orders";
import { getDbNow } from "@/server/clock";
import { getVendorWorkOrder, type VendorWorkOrderDetailDTO } from "@/server/work-orders/queries";

import { RespondButtons, WorkUpdateForm } from "./vendor-work-order-controls";

export const metadata: Metadata = { title: "Work order" };

export default async function VendorWorkOrderPage({ params }: PageProps<"/vendor/work-orders/[id]">) {
  const vendor = await requireVendor();
  if (vendor.vendorStatus !== "APPROVED") notFound();
  const { id } = await params;
  // Ownership enforced in the query (vendor id from the session); others get a 404.
  const wo = await getVendorWorkOrder(vendor.vendorProfileId, id);
  if (!wo) notFound();
  const today = pktDateString(await getDbNow());

  return (
    <>
      <PageHeader
        back={{ href: "/vendor/work-orders", label: "Work orders" }}
        eyebrow={
          <>
            <WorkOrderStatusBadge status={wo.status} />
            <span className="font-mono text-xs text-muted-foreground">{wo.tenderReference}</span>
          </>
        }
        title={`Work order ${wo.workOrderNumber}`}
        description={`${wo.tenderTitle} · issued ${formatDate(wo.createdAt)}`}
      />

      <VendorStatusBanner wo={wo} />

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-6">
          {vendorCanRespond(wo.status) ? (
            <section className="rounded-xl border border-info/20 bg-info-soft p-5 sm:p-6">
              <h2 className="font-semibold">Please respond to this work order</h2>
              <p className="mt-1 mb-4 text-sm text-muted-foreground">Review the agreed terms and instructions, then accept or decline.</p>
              <RespondButtons id={wo.id} />
            </section>
          ) : null}

          {vendorCanReport(wo.status) ? (
            <WorkUpdateForm id={wo.id} currentProgress={wo.progressPercent} today={today} maxUploadMb={serverEnv.MAX_UPLOAD_MB} />
          ) : null}

          <SectionCard title="Agreed terms" description="As awarded — these terms do not change.">
            <DetailList
              items={[
                { label: "Awarded price", value: <span className="text-lg font-semibold tabular">{formatPKR(wo.awardedPrice)}</span> },
                { label: "Quantity", value: <span className="tabular">{formatQuantity(wo.quantity)} {wo.unit}</span> },
                { label: "Agreed delivery duration", value: pluralDays(wo.deliveryDays) },
                { label: "Required completion date", value: formatDate(wo.requiredCompletionDate, { dateOnly: true }) },
                { label: "Material / quality", value: wo.materialSpecification + (wo.brandSpecification ? `\nBrand: ${wo.brandSpecification}` : ""), wide: true },
                { label: "Tender specifications", value: wo.tenderSpecifications, wide: true },
                { label: "Delivery location", value: wo.deliveryLocation, wide: true },
              ]}
            />
          </SectionCard>
          <SectionCard title="Work instructions">
            <p className="text-sm leading-relaxed whitespace-pre-line">{wo.workInstructions}</p>
          </SectionCard>
        </div>

        <div className="flex min-w-0 flex-col gap-6">
          <SectionCard title="Progress">
            <div className="flex items-center gap-3">
              <Progress value={wo.progressPercent} className="h-2" aria-label="Progress" />
              <span className="w-10 text-right text-sm font-semibold tabular">{wo.progressPercent}%</span>
            </div>
            {wo.estimatedCompletionDate ? (
              <p className="mt-3 text-xs text-muted-foreground">Estimated completion: {formatDate(wo.estimatedCompletionDate, { dateOnly: true })}</p>
            ) : null}
          </SectionCard>
          {wo.rating ? (
            <SectionCard
              title={
                <span className="flex items-center gap-2">
                  <Star className="size-4 text-warning" /> Your rating
                </span>
              }
            >
              <div className="space-y-3">
                <ScoreRow label="Work quality" value={wo.rating.qualityScore} />
                <ScoreRow label="Timeliness" value={wo.rating.timelinessScore} />
                <ScoreRow label="Communication" value={wo.rating.communicationScore} />
              </div>
            </SectionCard>
          ) : null}
          <SectionCard title="Your updates" flush>
            <UpdateTimeline updates={wo.updates} />
          </SectionCard>
        </div>
      </div>
    </>
  );
}

function VendorStatusBanner({ wo }: { wo: VendorWorkOrderDetailDTO }) {
  const box = "mb-6 rounded-xl border px-5 py-4 text-sm";
  switch (wo.status) {
    case "DECLINED":
      return (
        <div className={`${box} border-destructive/15 bg-danger-soft`}>
          <p className="font-medium text-destructive">You declined this work order on {formatDateTime(wo.declinedAt)}</p>
          {wo.declineReason ? <p className="mt-1 text-foreground/80">{wo.declineReason}</p> : null}
        </div>
      );
    case "COMPLETION_SUBMITTED":
      return (
        <div className={`${box} border-info/20 bg-info-soft`}>
          <p className="font-medium text-info">Completion submitted {formatDateTime(wo.completionSubmittedAt)} — awaiting verification by the procurement office.</p>
        </div>
      );
    case "COMPLETED":
      return (
        <div className={`${box} border-primary/20 bg-accent/50`}>
          <p className="font-medium">Completed — verified on {formatDateTime(wo.completedAt)}. Thank you.</p>
        </div>
      );
    case "CANCELLED":
      return (
        <div className={`${box} border-foreground/10 bg-muted`}>
          <p className="font-medium">This work order was cancelled on {formatDateTime(wo.cancelledAt)}</p>
          {wo.cancellationReason ? <p className="mt-1 text-muted-foreground">{wo.cancellationReason}</p> : null}
        </div>
      );
    case "IN_PROGRESS":
      return wo.completionRejectionReason ? (
        <div className={`${box} border-warning/20 bg-warning-soft`}>
          <p className="font-medium text-warning">Your completion was returned for further work</p>
          <p className="mt-1 text-foreground/80">{wo.completionRejectionReason}</p>
        </div>
      ) : null;
    default:
      return null;
  }
}
