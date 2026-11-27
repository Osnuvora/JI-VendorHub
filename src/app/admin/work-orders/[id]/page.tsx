import { History, Lock, Mail, MapPin, Phone, Star } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { ActivityList } from "@/components/shared/activity-list";
import { FlashToast } from "@/components/shared/flash-toast";
import { PageHeader } from "@/components/shared/page-header";
import { DetailList, SectionCard } from "@/components/shared/section-card";
import { VendorStatusBadge, WorkOrderStatusBadge } from "@/components/shared/status-badge";
import { buttonVariants } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { ScoreRow } from "@/components/work-orders/rating-display";
import { UpdateTimeline } from "@/components/work-orders/update-timeline";
import { requireAdmin } from "@/lib/auth/dal";
import { pluralDays } from "@/lib/bidding";
import { formatDate, formatDateTime } from "@/lib/datetime";
import { formatQuantity } from "@/lib/format";
import { formatPKR } from "@/lib/money";
import { getVendorRatingSummary, getWorkOrderForAdmin } from "@/server/work-orders/queries";

import { AdminWorkOrderActions } from "./admin-work-order-actions";
import { RatingForm } from "./rating-form";

export const metadata: Metadata = { title: "Work order" };

export default async function AdminWorkOrderPage({ params }: PageProps<"/admin/work-orders/[id]">) {
  await requireAdmin();
  const { id } = await params;
  const wo = await getWorkOrderForAdmin(id);
  if (!wo) notFound();
  const vendorRating = await getVendorRatingSummary(wo.vendor.id);

  return (
    <>
      <FlashToast param="created" messages={{ "1": "Work order issued. The vendor has been notified." }} />
      <PageHeader
        back={{ href: "/admin/work-orders", label: "Work orders" }}
        eyebrow={
          <>
            <WorkOrderStatusBadge status={wo.status} />
            <Link href={`/admin/tenders/${wo.tenderId}`} className="font-mono text-xs text-muted-foreground hover:text-primary">
              {wo.tenderReference}
            </Link>
          </>
        }
        title={`Work order ${wo.workOrderNumber}`}
        description={`${wo.tenderTitle} · issued ${formatDate(wo.createdAt)} by ${wo.createdBy.name}`}
        actions={<AdminWorkOrderActions id={wo.id} status={wo.status} />}
      />

      <StatusBanner wo={wo} />

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-6">
          <SectionCard title="Agreed terms" description={`Snapshot of the awarded bid (version ${wo.bidVersion.versionNumber}) — cannot change.`}>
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
          <SectionCard title="Progress and completion" description="Reported by the vendor." flush>
            <div className="flex items-center gap-3 border-b px-5 py-4 sm:px-6">
              <Progress value={wo.progressPercent} className="h-2" aria-label="Progress" />
              <span className="w-10 text-right text-sm font-semibold tabular">{wo.progressPercent}%</span>
            </div>
            <UpdateTimeline updates={wo.updates} />
          </SectionCard>
        </div>

        <div className="flex min-w-0 flex-col gap-6">
          {wo.status === "COMPLETED" ? (
            <SectionCard
              title={
                <span className="flex items-center gap-2">
                  <Star className="size-4 text-warning" /> Vendor rating
                </span>
              }
              description={wo.rating ? `By ${wo.rating.ratedBy.name}, ${formatDateTime(wo.rating.createdAt)}` : "Rate the vendor for this work order."}
            >
              {wo.rating ? (
                <div className="space-y-3">
                  <ScoreRow label="Work quality" value={wo.rating.qualityScore} />
                  <ScoreRow label="Timeliness" value={wo.rating.timelinessScore} />
                  <ScoreRow label="Communication" value={wo.rating.communicationScore} />
                  {wo.rating.comment ? <p className="border-t pt-3 text-sm text-muted-foreground">{wo.rating.comment}</p> : null}
                </div>
              ) : (
                <RatingForm workOrderId={wo.id} />
              )}
            </SectionCard>
          ) : null}

          {wo.adminNotes ? (
            <SectionCard
              title={
                <span className="flex items-center gap-2">
                  <Lock className="size-3.5 text-muted-foreground" /> Admin notes
                </span>
              }
              description="Private — not visible to the vendor."
            >
              <p className="text-sm leading-relaxed whitespace-pre-line">{wo.adminNotes}</p>
            </SectionCard>
          ) : null}

          <SectionCard
            title="Vendor"
            action={
              <Link href={`/admin/vendors/${wo.vendor.id}`} className={buttonVariants({ variant: "ghost", size: "sm" })}>
                Profile
              </Link>
            }
          >
            <div className="space-y-2.5 text-sm">
              <p className="font-semibold">{wo.vendor.businessName}</p>
              <VendorStatusBadge status={wo.vendor.status} />
              <p className="flex items-center gap-2 text-muted-foreground"><Mail className="size-3.5" /> {wo.vendor.user.email}</p>
              <p className="flex items-center gap-2 text-muted-foreground"><Phone className="size-3.5" /> {wo.vendor.phone}</p>
              <p className="flex items-center gap-2 text-muted-foreground"><MapPin className="size-3.5" /> {wo.vendor.city}</p>
              <p className="border-t pt-2.5 text-xs text-muted-foreground">
                {vendorRating.overall
                  ? `Average rating ${vendorRating.overall} / 5 from ${vendorRating.count} completed work order${vendorRating.count === 1 ? "" : "s"}`
                  : "No ratings yet"}
              </p>
            </div>
          </SectionCard>

          <SectionCard title="History">
            {wo.history.length ? <ActivityList items={wo.history} compact /> : <p className="flex items-center gap-2 text-sm text-muted-foreground"><History className="size-4" /> No history yet.</p>}
          </SectionCard>
        </div>
      </div>
    </>
  );
}

function StatusBanner({ wo }: { wo: NonNullable<Awaited<ReturnType<typeof getWorkOrderForAdmin>>> }) {
  const box = "mb-6 rounded-xl border px-5 py-4 text-sm";
  switch (wo.status) {
    case "ISSUED":
      return <div className={`${box} border-info/20 bg-info-soft`}><p className="font-medium text-info">Waiting for the vendor to accept or decline.</p></div>;
    case "DECLINED":
      return (
        <div className={`${box} border-destructive/15 bg-danger-soft`}>
          <p className="font-medium text-destructive">Declined by the vendor {formatDateTime(wo.declinedAt)}</p>
          {wo.declineReason ? <p className="mt-1 text-foreground/80">{wo.declineReason}</p> : null}
        </div>
      );
    case "COMPLETION_SUBMITTED":
      return (
        <div className={`${box} border-info/20 bg-info-soft`}>
          <p className="font-medium text-info">
            Completion submitted {formatDateTime(wo.completionSubmittedAt)} · completed on {formatDate(wo.completionDate, { dateOnly: true })}
          </p>
          {wo.completionNotes ? <p className="mt-1 text-foreground/80">{wo.completionNotes}</p> : null}
          <p className="mt-1 text-muted-foreground">Inspect the work, then verify or reject the completion.</p>
        </div>
      );
    case "COMPLETED":
      return (
        <div className={`${box} border-primary/20 bg-accent/50`}>
          <p className="font-medium text-foreground">
            Completed — verified {formatDateTime(wo.completedAt)}
            {wo.verifiedBy ? ` by ${wo.verifiedBy.name}` : ""}
          </p>
        </div>
      );
    case "CANCELLED":
      return (
        <div className={`${box} border-foreground/10 bg-muted`}>
          <p className="font-medium">Cancelled {formatDateTime(wo.cancelledAt)}</p>
          {wo.cancellationReason ? <p className="mt-1 text-muted-foreground">{wo.cancellationReason}</p> : null}
        </div>
      );
    default:
      return wo.completionRejectionReason && wo.status === "IN_PROGRESS" ? (
        <div className={`${box} border-warning/20 bg-warning-soft`}>
          <p className="font-medium text-warning">Completion was returned {formatDateTime(wo.completionRejectedAt)}</p>
          <p className="mt-1 text-foreground/80">{wo.completionRejectionReason}</p>
        </div>
      ) : null;
  }
}
