import { CalendarClock } from "lucide-react";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { BidForm } from "@/components/bids/bid-form";
import { Countdown } from "@/components/bids/countdown";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { requireVendor } from "@/lib/auth/dal";
import { formatDateTime } from "@/lib/datetime";
import { formatQuantity } from "@/lib/format";
import { getVendorTenderDetail } from "@/server/bids/vendor-queries";
import { getDbNow } from "@/server/clock";
import { ensureDueTendersClosed } from "@/server/tenders/closure";

export const metadata: Metadata = { title: "Submit bid" };

export default async function VendorBidPage({ params }: PageProps<"/vendor/tenders/[id]/bid">) {
  const vendor = await requireVendor();
  if (vendor.vendorStatus !== "APPROVED") notFound();

  const { id } = await params;
  await ensureDueTendersClosed();
  const now = await getDbNow();
  const tender = await getVendorTenderDetail(vendor.vendorProfileId, id, now);
  if (!tender) notFound();
  // Closed, cancelled or awarded: back to the tender page, which explains why.
  if (!tender.biddingOpen || !tender.bidDeadline) redirect(`/vendor/tenders/${id}`);

  const current = tender.bid?.current ?? null;
  const quantityLabel = `${formatQuantity(tender.quantity)} ${tender.unit}`;

  return (
    <>
      <PageHeader
        back={{ href: `/vendor/tenders/${id}`, label: "Back to tender" }}
        eyebrow={<span className="font-mono text-xs text-muted-foreground">{tender.referenceNumber}</span>}
        title={current ? "Revise your bid" : "Submit your bid"}
        description={tender.title}
      />

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <BidForm
          tenderId={id}
          revision={current?.versionNumber ?? null}
          quantityLabel={quantityLabel}
          cancelHref={`/vendor/tenders/${id}`}
          defaults={{
            totalPrice: current?.totalPrice ?? "",
            materialDescription: current?.materialDescription ?? "",
            brandSpecification: current?.brandSpecification ?? "",
            deliveryDays: current ? String(current.deliveryDays) : "",
            priceValidityDays: current ? String(current.priceValidityDays) : "",
            notes: current?.notes ?? "",
          }}
        />

        <div className="flex min-w-0 flex-col gap-6 xl:sticky xl:top-24 xl:self-start">
          <SectionCard title="Deadline" description="Pakistan Standard Time">
            <p className="flex items-center gap-2 text-sm font-medium">
              <CalendarClock className="size-4 text-muted-foreground" />
              {formatDateTime(tender.bidDeadline)}
            </p>
            <Countdown variant="blocks" deadline={tender.bidDeadline.toISOString()} serverNow={now.toISOString()} className="mt-3" />
            <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
              The server clock decides. Submissions received at or after the deadline are rejected automatically.
            </p>
          </SectionCard>
          <SectionCard title="Tender requirements" description="Read-only — set by the procurement office.">
            <dl className="space-y-4 text-sm">
              <div>
                <dt className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Quantity</dt>
                <dd className="mt-1 tabular">{quantityLabel}</dd>
              </div>
              <div>
                <dt className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Delivery location</dt>
                <dd className="mt-1">{tender.deliveryLocation}</dd>
              </div>
              <div>
                <dt className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Specifications</dt>
                <dd className="mt-1 line-clamp-[10] leading-relaxed whitespace-pre-line text-muted-foreground">{tender.specifications}</dd>
              </div>
            </dl>
          </SectionCard>
        </div>
      </div>
    </>
  );
}
