import { Award, Lock, Mail, MapPin, Phone } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { TenderStatusBadge, VendorStatusBadge } from "@/components/shared/status-badge";
import { buttonVariants } from "@/components/ui/button";
import { requireAdmin } from "@/lib/auth/dal";
import { pluralDays } from "@/lib/bidding";
import { formatDateTime } from "@/lib/datetime";
import { formatPKR } from "@/lib/money";
import { cn } from "@/lib/utils";
import { getBidForAdmin } from "@/server/bids/admin-queries";
import { getDbNow } from "@/server/clock";
import { ensureDueTendersClosed } from "@/server/tenders/closure";

import { AwardDialog } from "../award-dialog";
import { EvaluationForm } from "./evaluation-form";

export const metadata: Metadata = { title: "Bid" };

export default async function AdminBidDetailPage({ params }: PageProps<"/admin/tenders/[id]/bids/[bidId]">) {
  await requireAdmin();
  const { id, bidId } = await params;
  await ensureDueTendersClosed();

  const data = await getBidForAdmin(id, bidId, await getDbNow());
  if (!data) notFound();
  const { header, bid } = data;

  if (!header.unsealed) {
    return (
      <>
        <PageHeader back={{ href: `/admin/tenders/${id}/bids`, label: "Bids" }} title="Bid sealed" />
        <SectionCard>
          <EmptyState icon={Lock} title="Bids are sealed until the deadline" description={`Bid details open after ${formatDateTime(header.bidDeadline)}.`} />
        </SectionCard>
      </>
    );
  }
  if (!bid) notFound();

  const current = bid.versions.find((v) => v.id === bid.currentVersionId) ?? bid.versions[0];
  const canAward = header.status === "CLOSED";
  const isAwarded = header.award?.bidId === bid.id;

  return (
    <>
      <PageHeader
        back={{ href: `/admin/tenders/${id}/bids`, label: "Bid comparison" }}
        eyebrow={
          <>
            <TenderStatusBadge status={header.effectiveStatus} />
            <span className="font-mono text-xs text-muted-foreground">{header.referenceNumber}</span>
          </>
        }
        title={bid.vendor.businessName}
        description={`Bid for ${header.title}`}
        actions={
          canAward && current && bid.vendor.status === "APPROVED" ? (
            <AwardDialog
              tenderId={id}
              size="default"
              isLowest={false}
              bid={{
                bidId: bid.id,
                vendorName: bid.vendor.businessName,
                totalPrice: current.totalPrice,
                deliveryDays: current.deliveryDays,
                versionNumber: current.versionNumber,
              }}
            />
          ) : null
        }
      />

      {isAwarded ? (
        <div className="mb-6 flex items-center gap-3 rounded-xl border border-primary/20 bg-accent/50 px-5 py-3.5 text-sm">
          <Award className="size-4 text-primary" />
          <span className="font-medium">This bid was selected</span>
          <span className="text-muted-foreground">· {formatDateTime(header.award?.awardedAt)}</span>
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-6">
          {current ? (
            <SectionCard title={`Current bid · version ${current.versionNumber}`} description={`Submitted ${formatDateTime(current.submittedAt)} PKT`}>
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-3">
                <div>
                  <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Total price</p>
                  <p className="mt-1 text-2xl font-semibold tabular">{formatPKR(current.totalPrice)}</p>
                </div>
                <div>
                  <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Delivery</p>
                  <p className="mt-1 text-lg font-medium">{pluralDays(current.deliveryDays)}</p>
                </div>
                <div>
                  <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Price validity</p>
                  <p className="mt-1 text-lg font-medium">{pluralDays(current.priceValidityDays)}</p>
                </div>
              </div>
              <div className="mt-6 space-y-4 border-t pt-5 text-sm">
                <div>
                  <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Material / quality</p>
                  <p className="mt-1 leading-relaxed whitespace-pre-line">{current.materialDescription}</p>
                </div>
                {current.brandSpecification ? (
                  <div>
                    <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Brand / specification</p>
                    <p className="mt-1">{current.brandSpecification}</p>
                  </div>
                ) : null}
                {current.notes ? (
                  <div>
                    <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Additional notes</p>
                    <p className="mt-1 leading-relaxed whitespace-pre-line">{current.notes}</p>
                  </div>
                ) : null}
              </div>
            </SectionCard>
          ) : null}

          <SectionCard title={`Version history · ${bid.versions.length}`} description="Every submission is stored as an immutable version." flush>
            <ol className="divide-y">
              {bid.versions.map((v) => {
                const isCurrent = v.id === bid.currentVersionId;
                return (
                  <li key={v.id} className="grid grid-cols-[auto_1fr] gap-4 px-5 py-4 sm:grid-cols-[auto_1fr_auto] sm:px-6">
                    <span
                      className={cn(
                        "flex size-8 items-center justify-center rounded-full text-xs font-semibold",
                        isCurrent ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground",
                      )}
                    >
                      v{v.versionNumber}
                    </span>
                    <div className="min-w-0 text-sm">
                      <p className="font-medium tabular">
                        {formatPKR(v.totalPrice)}
                        {isCurrent ? <span className="ml-2 text-xs font-normal text-primary">Current</span> : null}
                      </p>
                      <p className="mt-0.5 line-clamp-2 text-muted-foreground">{v.materialDescription}</p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        Delivery {pluralDays(v.deliveryDays)} · Valid {pluralDays(v.priceValidityDays)} · by {v.submittedBy.name}
                      </p>
                    </div>
                    <span className="col-start-2 text-xs text-muted-foreground sm:col-start-auto">{formatDateTime(v.submittedAt)}</span>
                  </li>
                );
              })}
            </ol>
          </SectionCard>
        </div>

        <div className="flex min-w-0 flex-col gap-6">
          <SectionCard
            title="Evaluation"
            description={
              bid.evaluation
                ? `Last saved by ${bid.evaluation.evaluatedBy.name}, ${formatDateTime(bid.evaluation.updatedAt)}`
                : canAward
                  ? "Not evaluated yet."
                  : "No evaluation recorded."
            }
          >
            <EvaluationForm
              bidId={bid.id}
              readOnly={!canAward}
              initial={
                bid.evaluation
                  ? {
                      priceScore: bid.evaluation.priceScore,
                      qualityScore: bid.evaluation.qualityScore,
                      deliveryScore: bid.evaluation.deliveryScore,
                      performanceScore: bid.evaluation.performanceScore,
                      notes: bid.evaluation.notes ?? "",
                    }
                  : null
              }
            />
          </SectionCard>

          <SectionCard
            title="Vendor"
            action={
              <Link href={`/admin/vendors/${bid.vendor.id}`} className={buttonVariants({ variant: "ghost", size: "sm" })}>
                Profile
              </Link>
            }
          >
            <div className="space-y-2.5 text-sm">
              <VendorStatusBadge status={bid.vendor.status} />
              <p className="font-medium">{bid.vendor.contactPerson}</p>
              <p className="flex items-center gap-2 text-muted-foreground"><Mail className="size-3.5" /> {bid.vendor.user.email}</p>
              <p className="flex items-center gap-2 text-muted-foreground"><Phone className="size-3.5" /> {bid.vendor.phone}</p>
              <p className="flex items-center gap-2 text-muted-foreground"><MapPin className="size-3.5" /> {bid.vendor.city}</p>
              <p className="pt-2 text-xs text-muted-foreground">
                First submitted {formatDateTime(bid.firstSubmittedAt)} · last {formatDateTime(bid.lastSubmittedAt)}
              </p>
            </div>
          </SectionCard>
        </div>
      </div>
    </>
  );
}
