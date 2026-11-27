import { ArrowRight, Award, CheckCircle2, ClipboardList, CircleAlert, History, Lock, MailPlus, Scale } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Countdown } from "@/components/bids/countdown";
import { buttonVariants } from "@/components/ui/button";
import { formatPKR } from "@/lib/money";
import { getParticipationSummary, getTenderBiddingHeader } from "@/server/bids/admin-queries";
import { getDbNow } from "@/server/clock";
import { ensureDueTendersClosed } from "@/server/tenders/closure";

import { ActivityList } from "@/components/shared/activity-list";
import { EmptyState } from "@/components/shared/empty-state";
import { FlashToast } from "@/components/shared/flash-toast";
import { PageHeader } from "@/components/shared/page-header";
import { DetailList, SectionCard } from "@/components/shared/section-card";
import { CategoryChip, TenderStatusBadge } from "@/components/shared/status-badge";
import { DocumentsManager } from "@/components/tenders/documents-manager";
import { requireAdmin } from "@/lib/auth/dal";
import { formatDate, formatDateTime } from "@/lib/datetime";
import { serverEnv } from "@/lib/env";
import { formatQuantity } from "@/lib/format";
import { getPublishIssues } from "@/lib/tender-rules";
import { getTenderForAdmin } from "@/server/tenders/queries";

import { TenderActions } from "./tender-actions";

export const metadata: Metadata = { title: "Tender" };

const FLASH = { draft: "Draft saved.", published: "Tender published. Invite vendors so they can view it and bid." };

export default async function TenderDetailPage({ params }: PageProps<"/admin/tenders/[id]">) {
  await requireAdmin();
  const { id } = await params;
  await ensureDueTendersClosed();
  const now = await getDbNow();
  const [tender, bidding, participation] = await Promise.all([
    getTenderForAdmin(id),
    getTenderBiddingHeader(id, now),
    getParticipationSummary(id),
  ]);
  if (!tender || !bidding) notFound();

  const issues = tender.status === "DRAFT" ? getPublishIssues(tender) : [];
  const biddingClosed = bidding.effectiveStatus === "CLOSED";

  return (
    <>
      <FlashToast param="saved" messages={FLASH} />
      <PageHeader
        back={{ href: "/admin/tenders", label: "All tenders" }}
        eyebrow={
          <>
            <TenderStatusBadge status={bidding.effectiveStatus} />
            <span className="font-mono text-xs text-muted-foreground">{tender.referenceNumber}</span>
          </>
        }
        title={tender.title}
        description={`Created by ${tender.createdBy.name} on ${formatDate(tender.createdAt)}`}
        actions={<TenderActions tenderId={tender.id} status={bidding.effectiveStatus} canPublish={issues.length === 0} />}
      />

      {bidding.award ? (
        <div className="mb-6 flex flex-col gap-4 rounded-xl border border-primary/20 bg-accent/50 px-5 py-4 sm:flex-row sm:items-center">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <Award className="size-5" />
          </span>
          <div className="min-w-0 flex-1 text-sm">
            <p className="font-semibold text-foreground">
              Awarded to {bidding.award.vendor.businessName} · {formatPKR(bidding.award.bidVersion.totalPrice)}
            </p>
            <p className="mt-0.5 text-muted-foreground">
              {formatDateTime(bidding.award.awardedAt)} by {bidding.award.awardedBy.name} · bid version {bidding.award.bidVersion.versionNumber}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link href={`/admin/tenders/${tender.id}/bids`} className={buttonVariants({ variant: "outline", size: "sm" })}>
              Award record <ArrowRight />
            </Link>
            {bidding.award.workOrder ? (
              <Link href={`/admin/work-orders/${bidding.award.workOrder.id}`} className={buttonVariants({ size: "sm" })}>
                <ClipboardList /> Work order {bidding.award.workOrder.workOrderNumber}
              </Link>
            ) : (
              <Link href={`/admin/tenders/${tender.id}/work-order`} className={buttonVariants({ size: "sm" })}>
                <ClipboardList /> Create work order
              </Link>
            )}
          </div>
        </div>
      ) : null}

      {tender.status === "CANCELLED" ? (
        <div className="mb-6 rounded-xl border border-destructive/15 bg-danger-soft px-5 py-4 text-sm">
          <p className="font-medium text-destructive">Cancelled {formatDateTime(tender.cancelledAt)}</p>
          {tender.cancellationReason ? <p className="mt-1 text-foreground/80">{tender.cancellationReason}</p> : null}
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-6">
          <SectionCard title="Overview">
            <DetailList
              items={[
                { label: "Service category", value: <CategoryChip name={tender.category.name} /> },
                { label: "Quantity", value: <span className="tabular">{formatQuantity(tender.quantity)} {tender.unit}</span> },
                { label: "Description", value: tender.description, wide: true },
              ]}
            />
          </SectionCard>
          <SectionCard title="Material / specifications">
            <p className="text-sm leading-relaxed whitespace-pre-line">{tender.specifications}</p>
          </SectionCard>
          <SectionCard title="Delivery & schedule" description="Pakistan Standard Time">
            <DetailList
              items={[
                { label: "Delivery location", value: tender.deliveryLocation, wide: true },
                { label: "Publication date", value: tender.publicationDate ? formatDateTime(tender.publicationDate) : "On publication" },
                {
                  label: "Bid submission deadline",
                  value: (
                    <>
                      {formatDateTime(tender.bidDeadline)}
                      {biddingClosed ? <span className="ml-2 text-xs font-medium text-warning">Closed</span> : null}
                    </>
                  ),
                },
                { label: "Required delivery date", value: formatDate(tender.requiredDeliveryDate, { dateOnly: true }) },
                { label: "Published", value: tender.publishedAt ? formatDateTime(tender.publishedAt) : "—" },
              ]}
            />
          </SectionCard>
          {tender.additionalInstructions ? (
            <SectionCard title="Additional instructions">
              <p className="text-sm leading-relaxed whitespace-pre-line">{tender.additionalInstructions}</p>
            </SectionCard>
          ) : null}
        </div>

        <div className="flex min-w-0 flex-col gap-6">
          {tender.status === "DRAFT" ? (
            <SectionCard title="Ready to publish?">
              {issues.length === 0 ? (
                <p className="flex items-start gap-2.5 text-sm text-success">
                  <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
                  All requirements are met. You can publish this tender.
                </p>
              ) : (
                <ul className="space-y-2.5">
                  {issues.map((issue) => (
                    <li key={issue} className="flex items-start gap-2.5 text-sm">
                      <CircleAlert className="mt-0.5 size-4 shrink-0 text-warning" />
                      {issue}
                    </li>
                  ))}
                </ul>
              )}
            </SectionCard>
          ) : null}

          {tender.status !== "DRAFT" ? (
            <SectionCard title="Bidding" description={bidding.unsealed ? "Bids are unsealed for evaluation." : "Bids stay sealed until the deadline."}>
              <dl className="grid grid-cols-3 gap-3 text-center">
                {[
                  { label: "Invited", value: participation.invited },
                  { label: "Viewed", value: participation.viewed },
                  { label: "Bids", value: participation.submitted },
                ].map((s) => (
                  <div key={s.label} className="rounded-lg border bg-muted/30 px-2 py-3">
                    <dd className="text-xl font-semibold tabular">{s.value}</dd>
                    <dt className="text-xs text-muted-foreground">{s.label}</dt>
                  </div>
                ))}
              </dl>
              {bidding.effectiveStatus === "PUBLISHED" && tender.bidDeadline ? (
                <p className="mt-4 flex items-center justify-between gap-2 text-sm">
                  <span className="flex items-center gap-1.5 text-muted-foreground">
                    <Lock className="size-3.5" /> Sealed until deadline
                  </span>
                  <Countdown deadline={tender.bidDeadline.toISOString()} serverNow={now.toISOString()} />
                </p>
              ) : null}
              <div className="mt-4 flex flex-col gap-2">
                {bidding.effectiveStatus === "PUBLISHED" ? (
                  <Link href={`/admin/tenders/${tender.id}/invitations`} className={buttonVariants({ className: "w-full" })}>
                    <MailPlus /> Manage invitations
                  </Link>
                ) : null}
                <Link
                  href={`/admin/tenders/${tender.id}/bids`}
                  className={buttonVariants({ variant: bidding.effectiveStatus === "CLOSED" ? "default" : "outline", className: "w-full" })}
                >
                  <Scale /> {bidding.unsealed ? "Compare & award bids" : "View participation"}
                </Link>
                {bidding.effectiveStatus !== "PUBLISHED" ? (
                  <Link href={`/admin/tenders/${tender.id}/invitations`} className={buttonVariants({ variant: "ghost", size: "sm" })}>
                    View invitations
                  </Link>
                ) : null}
              </div>
            </SectionCard>
          ) : null}

          <SectionCard
            title="Documents"
            description={tender.status === "DRAFT" ? "Visible to invited vendors once published." : "Shared with invited vendors."}
            flush
          >
            <DocumentsManager
              tenderId={tender.id}
              documents={tender.documents}
              canUpload={tender.status === "DRAFT" || bidding.effectiveStatus === "PUBLISHED"}
              canDelete={tender.status === "DRAFT"}
              maxUploadMb={serverEnv.MAX_UPLOAD_MB}
            />
          </SectionCard>

          <SectionCard title="History">
            {tender.history.length === 0 ? (
              <EmptyState icon={History} title="No history yet" className="py-6" />
            ) : (
              <ActivityList items={tender.history} compact />
            )}
          </SectionCard>
        </div>
      </div>
    </>
  );
}
