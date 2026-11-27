import { Award, Ban, Clock, Gavel, History, Lock, Paperclip, PencilLine, ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Countdown } from "@/components/bids/countdown";
import { EmptyState } from "@/components/shared/empty-state";
import { FlashToast } from "@/components/shared/flash-toast";
import { PageHeader } from "@/components/shared/page-header";
import { DetailList, SectionCard } from "@/components/shared/section-card";
import { BidStateBadge, CategoryChip, TenderStatusBadge } from "@/components/shared/status-badge";
import { DocumentRow } from "@/components/tenders/document-row";
import { buttonVariants } from "@/components/ui/button";
import { requireVendor } from "@/lib/auth/dal";
import { pluralDays } from "@/lib/bidding";
import { formatDate, formatDateTime } from "@/lib/datetime";
import { formatQuantity } from "@/lib/format";
import { formatPKR } from "@/lib/money";
import { cn } from "@/lib/utils";
import { getVendorTenderDetail, type VendorTenderDetailDTO } from "@/server/bids/vendor-queries";
import { getVendorWorkOrderIdForTender } from "@/server/work-orders/queries";
import { getDbNow } from "@/server/clock";
import { ensureDueTendersClosed } from "@/server/tenders/closure";

export const metadata: Metadata = { title: "Tender" };

const FLASH = { submitted: "Your bid has been submitted.", updated: "Your bid has been updated." };

export default async function VendorTenderDetailPage({ params }: PageProps<"/vendor/tenders/[id]">) {
  const vendor = await requireVendor();
  // Only approved vendors with a live invitation may see tender details; others get a 404.
  if (vendor.vendorStatus !== "APPROVED") notFound();

  const { id } = await params;
  await ensureDueTendersClosed();
  const now = await getDbNow();
  const tender = await getVendorTenderDetail(vendor.vendorProfileId, id, now);
  if (!tender) notFound();

  return (
    <>
      <FlashToast param="bid" messages={FLASH} />
      <PageHeader
        back={{ href: "/vendor/tenders", label: "My tenders" }}
        eyebrow={
          <>
            <TenderStatusBadge status={tender.tenderStatus} />
            <CategoryChip name={tender.categoryName} />
            <span className="font-mono text-xs text-muted-foreground">{tender.referenceNumber}</span>
          </>
        }
        title={tender.title}
        description={`Published ${formatDate(tender.publishedAt)}`}
      />

      <OutcomeBanner tender={tender} workOrderId={tender.bidState === "AWARDED" ? await getVendorWorkOrderIdForTender(vendor.vendorProfileId, tender.tenderId) : null} />

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-6">
          <SectionCard title="Description">
            <p className="text-sm leading-relaxed whitespace-pre-line">{tender.description}</p>
          </SectionCard>
          <SectionCard title="Material / specifications">
            <p className="text-sm leading-relaxed whitespace-pre-line">{tender.specifications}</p>
          </SectionCard>
          <SectionCard title="Delivery" description="Pakistan Standard Time">
            <DetailList
              items={[
                { label: "Quantity", value: <span className="tabular">{formatQuantity(tender.quantity)} {tender.unit}</span> },
                { label: "Required delivery date", value: formatDate(tender.requiredDeliveryDate, { dateOnly: true }) },
                { label: "Delivery location", value: tender.deliveryLocation, wide: true },
              ]}
            />
          </SectionCard>
          {tender.additionalInstructions ? (
            <SectionCard title="Additional instructions">
              <p className="text-sm leading-relaxed whitespace-pre-line">{tender.additionalInstructions}</p>
            </SectionCard>
          ) : null}
          {tender.bid && tender.bid.versions.length > 0 ? <VersionHistory tender={tender} /> : null}
        </div>

        <div className="flex min-w-0 flex-col gap-6">
          <BidPanel tender={tender} now={now} />

          <SectionCard title="Documents" flush>
            {tender.tenderStatus === "CANCELLED" ? (
              <EmptyState icon={Ban} title="Documents withdrawn" description="This tender has been cancelled." className="py-8" />
            ) : tender.documents.length === 0 ? (
              <EmptyState icon={Paperclip} title="No documents attached" className="py-8" />
            ) : (
              <ul className="divide-y">
                {tender.documents.map((doc) => (
                  <DocumentRow key={doc.id} doc={doc} />
                ))}
              </ul>
            )}
          </SectionCard>
        </div>
      </div>
    </>
  );
}

function OutcomeBanner({ tender, workOrderId }: { tender: VendorTenderDetailDTO; workOrderId: string | null }) {
  if (tender.bidState === "AWARDED") {
    return (
      <div className="mb-6 flex items-start gap-4 rounded-xl border border-primary/20 bg-accent/50 px-5 py-4">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
          <Award className="size-5" />
        </span>
        <div>
          <p className="font-semibold text-foreground">Congratulations — your bid was selected</p>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Awarded on {formatDateTime(tender.awardedAt)}.{" "}
            {workOrderId ? "Your work order has been issued." : "The procurement office will issue a work order."}
          </p>
        </div>
        {workOrderId ? (
          <Link href={`/vendor/work-orders/${workOrderId}`} className={buttonVariants({ size: "sm", className: "ml-auto shrink-0" })}>
            View work order
          </Link>
        ) : null}
      </div>
    );
  }
  if (tender.bidState === "NOT_SELECTED") {
    return (
      <div className="mb-6 rounded-xl border bg-muted/60 px-5 py-4 text-sm">
        <p className="font-medium text-foreground">This tender has been awarded</p>
        <p className="mt-0.5 text-muted-foreground">
          Thank you for your bid. It was not selected on this occasion. Details of other bids are confidential.
        </p>
      </div>
    );
  }
  if (tender.tenderStatus === "CANCELLED") {
    return (
      <div className="mb-6 rounded-xl border border-destructive/15 bg-danger-soft px-5 py-4 text-sm">
        <p className="font-medium text-destructive">This tender has been cancelled</p>
        {tender.cancellationReason ? <p className="mt-1 text-foreground/80">{tender.cancellationReason}</p> : null}
      </div>
    );
  }
  return null;
}

function BidPanel({ tender, now }: { tender: VendorTenderDetailDTO; now: Date }) {
  const current = tender.bid?.current ?? null;
  return (
    <section className="overflow-hidden rounded-xl border bg-card shadow-card">
      <header className="flex items-center justify-between gap-3 border-b px-5 py-4 sm:px-6">
        <h2 className="text-[0.95rem] font-semibold">Your bid</h2>
        <BidStateBadge state={tender.bidState} />
      </header>
      <div className="space-y-5 px-5 py-5 sm:px-6">
        <div>
          <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Submission deadline</p>
          <p className="mt-1 text-sm font-medium">{formatDateTime(tender.bidDeadline)} PKT</p>
          {tender.biddingOpen && tender.bidDeadline ? (
            <Countdown
              variant="blocks"
              deadline={tender.bidDeadline.toISOString()}
              serverNow={now.toISOString()}
              className="mt-3"
            />
          ) : tender.tenderStatus !== "CANCELLED" ? (
            <p className="mt-2 flex items-center gap-1.5 text-sm text-warning">
              <Lock className="size-3.5" /> Bidding closed. Bids are sealed for evaluation.
            </p>
          ) : null}
        </div>

        {current ? (
          <div className="rounded-lg border bg-muted/30 p-4">
            <div className="flex items-baseline justify-between gap-3">
              <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                Current bid · version {current.versionNumber}
              </p>
            </div>
            <p className="mt-1.5 text-2xl font-semibold tracking-tight tabular" data-testid="own-bid-total">
              {formatPKR(current.totalPrice)}
            </p>
            <dl className="mt-3 grid grid-cols-2 gap-3 text-sm">
              <div>
                <dt className="text-xs text-muted-foreground">Delivery</dt>
                <dd className="font-medium">{pluralDays(current.deliveryDays)}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Price valid for</dt>
                <dd className="font-medium">{pluralDays(current.priceValidityDays)}</dd>
              </div>
            </dl>
            <p className="mt-3 text-xs text-muted-foreground">Received {formatDateTime(current.submittedAt)} PKT</p>
          </div>
        ) : tender.biddingOpen ? (
          <p className="text-sm text-muted-foreground">You have not submitted a bid for this tender yet.</p>
        ) : tender.tenderStatus !== "CANCELLED" ? (
          <p className="text-sm text-muted-foreground">No bid was submitted before the deadline.</p>
        ) : null}

        {tender.biddingOpen ? (
          <Link
            href={`/vendor/tenders/${tender.tenderId}/bid`}
            className={buttonVariants({ className: "w-full", size: "lg" })}
          >
            {current ? (
              <>
                <PencilLine /> Revise bid
              </>
            ) : (
              <>
                <Gavel /> Submit bid
              </>
            )}
          </Link>
        ) : null}

        <p className="flex items-start gap-2 text-xs leading-relaxed text-muted-foreground">
          <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-primary" />
          Your bid is confidential. Other vendors cannot see your price or identity, and you cannot see theirs.
        </p>
      </div>
    </section>
  );
}

function VersionHistory({ tender }: { tender: VendorTenderDetailDTO }) {
  const versions = tender.bid?.versions ?? [];
  return (
    <SectionCard
      title={
        <span className="flex items-center gap-2">
          <History className="size-4 text-muted-foreground" /> Your submission history
        </span>
      }
      description="Each submission is kept as a separate, unchangeable version. Only the latest version is evaluated."
      flush
    >
      <ol className="divide-y">
        {versions.map((v, i) => (
          <li key={v.versionNumber} className={cn("grid grid-cols-[auto_1fr_auto] items-start gap-4 px-5 py-4 sm:px-6", i > 0 && "text-muted-foreground")}>
            <span
              className={cn(
                "flex size-8 items-center justify-center rounded-full text-xs font-semibold",
                i === 0 ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground",
              )}
            >
              v{v.versionNumber}
            </span>
            <div className="min-w-0 text-sm">
              <p className={cn("font-medium", i === 0 && "text-foreground")}>
                {formatPKR(v.totalPrice)}
                {i === 0 ? <span className="ml-2 text-xs font-normal text-primary">Current</span> : null}
              </p>
              <p className="mt-0.5 line-clamp-2 text-xs">{v.materialDescription}</p>
              <p className="mt-1 text-xs">
                Delivery {pluralDays(v.deliveryDays)} · Valid {pluralDays(v.priceValidityDays)}
                {v.brandSpecification ? ` · ${v.brandSpecification}` : ""}
              </p>
            </div>
            <span className="flex items-center gap-1 text-xs whitespace-nowrap">
              <Clock className="size-3" />
              {formatDateTime(v.submittedAt)}
            </span>
          </li>
        ))}
      </ol>
    </SectionCard>
  );
}
