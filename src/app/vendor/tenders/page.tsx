import { ArrowRight, CalendarClock, FileText, Lock, ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { Countdown } from "@/components/bids/countdown";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { BidStateBadge, CategoryChip, NewBadge, TenderStatusBadge } from "@/components/shared/status-badge";
import { requireVendor } from "@/lib/auth/dal";
import { isNewlyPublished } from "@/lib/bidding";
import { formatDateTime } from "@/lib/datetime";
import { cn } from "@/lib/utils";
import { listVendorTenders, type VendorTenderListItemDTO } from "@/server/bids/vendor-queries";
import { getDbNow } from "@/server/clock";
import { ensureDueTendersClosed } from "@/server/tenders/closure";

export const metadata: Metadata = { title: "My tenders" };

export default async function VendorTendersPage() {
  const vendor = await requireVendor();

  if (vendor.vendorStatus !== "APPROVED") {
    return (
      <>
        <PageHeader title="My tenders" />
        <div className="rounded-xl border bg-card shadow-card">
          <EmptyState
            icon={Lock}
            title="Tenders are available to approved vendors"
            description={
              vendor.vendorStatus === "PENDING"
                ? "Your application is still under review. Tender invitations will appear here once you are approved."
                : "Your account does not currently have access to tenders. Please contact the procurement office."
            }
          />
        </div>
      </>
    );
  }

  await ensureDueTendersClosed();
  const now = await getDbNow();
  const tenders = await listVendorTenders(vendor.vendorProfileId, now);
  const open = tenders.filter((t) => t.tenderStatus === "PUBLISHED");
  const past = tenders.filter((t) => t.tenderStatus !== "PUBLISHED");

  return (
    <>
      <PageHeader
        title="My tenders"
        description="All open tenders from JI District Central. Submit and revise your sealed bid until the deadline."
      />

      <div className="mb-6 flex items-start gap-3 rounded-xl border border-primary/15 bg-accent/40 px-5 py-4 text-sm">
        <ShieldCheck className="mt-0.5 size-4 shrink-0 text-primary" />
        <p className="text-foreground/80">
          <span className="font-medium text-foreground">Sealed bidding.</span> Your bid is confidential — other vendors
          cannot see your price, your details or whether you have bid. Bids are opened by the procurement office only
          after the deadline.
        </p>
      </div>

      {tenders.length === 0 ? (
        <div className="rounded-xl border bg-card shadow-card">
          <EmptyState
            icon={FileText}
            title="No open tenders right now"
            description="New tenders appear here as soon as the procurement office publishes them."
          />
        </div>
      ) : (
        <div className="space-y-10">
          <TenderGroup title="Open for bidding" items={open} now={now} empty="No tenders are currently open for your bid." />
          {past.length ? <TenderGroup title="Your past bids" items={past} now={now} /> : null}
        </div>
      )}
    </>
  );
}

function TenderGroup({
  title,
  items,
  now,
  empty,
}: {
  title: string;
  items: VendorTenderListItemDTO[];
  now: Date;
  empty?: string;
}) {
  return (
    <section>
      <h2 className="mb-3 text-sm font-semibold text-muted-foreground">
        {title} · {items.length}
      </h2>
      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">{empty}</p>
      ) : (
        <div className="overflow-hidden rounded-xl border bg-card shadow-card">
          <ul className="divide-y">
            {items.map((t) => {
              const open = t.tenderStatus === "PUBLISHED";
              return (
                <li key={t.tenderId}>
                  <Link
                    href={`/vendor/tenders/${t.tenderId}`}
                    className={cn(
                      "group grid grid-cols-1 gap-3 px-5 py-4 transition-colors hover:bg-muted/40 sm:px-6 md:grid-cols-[minmax(0,1fr)_14rem_11rem_1.25rem] md:items-center md:gap-6",
                      !open && "opacity-90",
                    )}
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs text-muted-foreground">{t.referenceNumber}</span>
                        <CategoryChip name={t.categoryName} className="h-5 text-[0.7rem]" />
                        {open && isNewlyPublished(t.publishedAt, now) ? <NewBadge /> : null}
                      </div>
                      <p className="mt-1 truncate font-medium text-foreground group-hover:text-primary">{t.title}</p>
                    </div>
                    <div className="text-sm">
                      <p className="flex items-center gap-1.5 text-foreground">
                        <CalendarClock className="size-3.5 text-muted-foreground" />
                        <span className="tabular">{formatDateTime(t.bidDeadline)}</span>
                      </p>
                      <div className="mt-1 pl-5 text-xs">
                        {open && t.bidDeadline ? (
                          <Countdown deadline={t.bidDeadline.toISOString()} serverNow={now.toISOString()} />
                        ) : (
                          // Effective status: past-deadline tenders read "Bidding closed".
                          <TenderStatusBadge status={t.tenderStatus} className="h-5 px-2 text-[0.7rem]" />
                        )}
                      </div>
                    </div>
                    <div>
                      <BidStateBadge state={t.bidState} />
                      {t.lastSubmittedAt ? (
                        <p className="mt-1 text-xs text-muted-foreground">
                          v{t.versionCount} · {formatDateTime(t.lastSubmittedAt)}
                        </p>
                      ) : null}
                    </div>
                    <ArrowRight className="hidden size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5 md:block" />
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}
