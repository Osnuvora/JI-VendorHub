import { ArrowRight, Check, Gavel, Mail, MapPin, Phone, Receipt } from "lucide-react";

import { Countdown } from "@/components/bids/countdown";
import { EmptyState } from "@/components/shared/empty-state";
import { BidStateBadge, NewBadge } from "@/components/shared/status-badge";
import { isNewlyPublished } from "@/lib/bidding";
import { formatDateTime } from "@/lib/datetime";
import { getVendorBiddingSummary } from "@/server/bids/vendor-queries";
import { VendorWorkOrderList } from "@/components/work-orders/vendor-work-order-list";
import { listVendorWorkOrders } from "@/server/work-orders/queries";
import { getDbNow } from "@/server/clock";
import { ensureDueTendersClosed } from "@/server/tenders/closure";
import type { Metadata } from "next";
import Link from "next/link";

import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { CategoryChip, VendorStatusBadge } from "@/components/shared/status-badge";
import { Progress } from "@/components/ui/progress";
import { buttonVariants } from "@/components/ui/button";
import { StatusHero } from "@/components/vendors/status-hero";
import { requireVendor } from "@/lib/auth/dal";
import { cn } from "@/lib/utils";
import { profileCompletion } from "@/lib/vendor-profile";
import { getOwnVendorProfile } from "@/server/vendors/queries";

export const metadata: Metadata = { title: "Dashboard" };

export default async function VendorDashboardPage() {
  const vendor = await requireVendor();
  // Profile id comes from the verified session — never from the URL.
  const profile = await getOwnVendorProfile(vendor.vendorProfileId);
  if (profile.status === "APPROVED") await ensureDueTendersClosed();
  const now = await getDbNow();
  const bidding = profile.status === "APPROVED" ? await getVendorBiddingSummary(vendor.vendorProfileId, now) : null;
  const openTenders = bidding?.openCount ?? 0;
  // Newest first, so freshly published tenders are seen straight away.
  const openItems = (bidding?.items ?? [])
    .filter((i) => i.tenderStatus === "PUBLISHED")
    .sort((a, b) => (b.publishedAt?.getTime() ?? 0) - (a.publishedAt?.getTime() ?? 0));
  const workOrders = profile.status === "APPROVED" ? await listVendorWorkOrders(vendor.vendorProfileId) : [];

  const completion = profileCompletion({
    ...profile,
    email: profile.user.email,
    categoryCount: profile.categories.length,
  });

  return (
    <>
      <PageHeader
        eyebrow={<VendorStatusBadge status={profile.status} />}
        title={profile.businessName}
        description="Your vendor account at a glance."
      />

      <StatusHero
        status={profile.status}
        reason={profile.statusReason}
        submittedAt={profile.createdAt}
        reviewedAt={profile.reviewedAt}
        openTenders={openTenders}
      />

      {bidding ? (
        <SectionCard
          className="mt-6"
          title="Open tenders"
          description="Tenders open for your bid right now"
          flush
          action={
            <Link href="/vendor/tenders" className={buttonVariants({ variant: "ghost", size: "sm" })}>
              All tenders <ArrowRight />
            </Link>
          }
        >
          <dl className="grid grid-cols-3 divide-x border-b text-center">
            {[
              { label: "Open for bidding", value: bidding.openCount, primary: true },
              { label: "Awaiting your bid", value: bidding.awaitingBid },
              { label: "Awarded", value: bidding.awarded },
            ].map((s) => (
              <div key={s.label} className="flex flex-col justify-end px-2 py-4">
                <dd className={cn("font-semibold tabular", s.primary ? "text-4xl text-primary" : "text-2xl")}>{s.value}</dd>
                <dt className={cn("mt-0.5 text-xs", s.primary ? "font-medium text-foreground" : "text-muted-foreground")}>{s.label}</dt>
              </div>
            ))}
          </dl>
          {openItems.length === 0 ? (
            <EmptyState icon={Gavel} title="No open tenders" description="New tenders appear here as soon as they are published." className="py-8" />
          ) : (
            <ul className="divide-y">
              {openItems.slice(0, 5).map((t) => (
                <li key={t.tenderId}>
                  <Link href={`/vendor/tenders/${t.tenderId}`} className="block px-5 py-3.5 transition-colors hover:bg-muted/40 sm:px-6">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="flex items-center gap-2 text-sm font-medium">
                          <span className="truncate">{t.title}</span>
                          {isNewlyPublished(t.publishedAt, now) ? <NewBadge /> : null}
                        </p>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          Closes {formatDateTime(t.bidDeadline)} ·{" "}
                          {t.bidDeadline ? <Countdown deadline={t.bidDeadline.toISOString()} serverNow={now.toISOString()} /> : null}
                        </p>
                      </div>
                      <BidStateBadge state={t.bidState} className="shrink-0" />
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {openItems.length > 5 ? (
            <Link href="/vendor/tenders" className="block border-t px-5 py-3 text-center text-sm font-medium text-primary hover:bg-muted/40 sm:px-6">
              View all {openItems.length} open tenders
            </Link>
          ) : null}
        </SectionCard>
      ) : null}

      {workOrders.length > 0 ? (
        <SectionCard
          className="mt-6"
          title="My work orders"
          description="Work awarded to you."
          flush
          action={
            <Link href="/vendor/work-orders" className={buttonVariants({ variant: "ghost", size: "sm" })}>
              All <ArrowRight />
            </Link>
          }
        >
          <VendorWorkOrderList items={workOrders.slice(0, 5)} />
        </SectionCard>
      ) : null}

      <div className="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-6">
          <SectionCard
            title="Profile summary"
            action={
              <Link href="/vendor/profile" className={buttonVariants({ variant: "ghost", size: "sm" })}>
                Edit profile <ArrowRight />
              </Link>
            }
          >
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
              <div>
                <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Contact person</p>
                <p className="mt-1.5 text-sm font-medium">{profile.contactPerson}</p>
              </div>
              <div>
                <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">NTN</p>
                <p className="mt-1.5 flex items-center gap-1.5 text-sm">
                  <Receipt className="size-3.5 text-muted-foreground" />
                  {profile.ntn || <span className="text-muted-foreground">Not provided</span>}
                </p>
              </div>
              <ul className="space-y-2.5 text-sm sm:col-span-2">
                <li className="flex items-center gap-2.5"><Mail className="size-4 text-muted-foreground" /> {profile.user.email}</li>
                <li className="flex items-center gap-2.5"><Phone className="size-4 text-muted-foreground" /> {profile.phone}</li>
                <li className="flex items-start gap-2.5"><MapPin className="mt-0.5 size-4 shrink-0 text-muted-foreground" /> {profile.address}, {profile.city}</li>
              </ul>
            </div>
          </SectionCard>

          <SectionCard title="Service categories" description="Assigned by the procurement office based on your application.">
            <div className="flex flex-wrap gap-2">
              {profile.categories.map(({ category }) => (
                <CategoryChip key={category.id} name={category.name} className="h-7 px-2.5 text-sm" />
              ))}
            </div>
          </SectionCard>
        </div>

        <div className="flex min-w-0 flex-col gap-6">
          <SectionCard title="Profile completion">
            <div className="flex items-baseline justify-between">
              <p className="text-3xl font-semibold tabular">{completion.percent}%</p>
              <p className="text-xs text-muted-foreground tabular">
                {completion.done} of {completion.total} complete
              </p>
            </div>
            <Progress value={completion.percent} className="mt-3 h-2" aria-label="Profile completion" />
            <ul className="mt-5 space-y-3">
              {completion.items.map((item) => (
                <li key={item.label} className="flex items-start gap-3">
                  <span
                    className={cn(
                      "mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full",
                      item.done ? "bg-primary text-primary-foreground" : "border border-dashed border-input",
                    )}
                  >
                    {item.done ? <Check className="size-3" strokeWidth={3} /> : null}
                  </span>
                  <div>
                    <p className={cn("text-sm", item.done ? "text-foreground" : "font-medium")}>{item.label}</p>
                    {!item.done ? <p className="text-xs text-muted-foreground">{item.hint}</p> : null}
                  </div>
                </li>
              ))}
            </ul>
          </SectionCard>
        </div>
      </div>
    </>
  );
}
