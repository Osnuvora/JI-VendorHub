import { ArrowDown, ArrowUp, ArrowUpDown, Award, ChevronRight, Lock, Scale, TrendingDown } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Countdown } from "@/components/bids/countdown";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { InvitationStatusBadge, TenderStatusBadge, VendorStatusBadge } from "@/components/shared/status-badge";
import { buttonVariants } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireAdmin } from "@/lib/auth/dal";
import { pluralDays } from "@/lib/bidding";
import { formatDateTime } from "@/lib/datetime";
import { formatQuantity } from "@/lib/format";
import { formatPKR } from "@/lib/money";
import { cn } from "@/lib/utils";
import { comparisonSortSchema, type ComparisonSort } from "@/lib/validations/bid";
import { getBidComparison, getParticipationSummary, getTenderBiddingHeader } from "@/server/bids/admin-queries";
import { listTenderInvitations } from "@/server/invitations/queries";
import { getDbNow } from "@/server/clock";
import { ensureDueTendersClosed } from "@/server/tenders/closure";

import { AwardDialog } from "./award-dialog";

export const metadata: Metadata = { title: "Bids" };

export default async function TenderBidsPage({ params, searchParams }: PageProps<"/admin/tenders/[id]/bids">) {
  await requireAdmin();
  const { id } = await params;
  const sort = comparisonSortSchema.parse(await searchParams);
  await ensureDueTendersClosed();

  const now = await getDbNow();
  const header = await getTenderBiddingHeader(id, now);
  if (!header || header.status === "DRAFT") notFound();

  const [participation, invitations, comparison] = await Promise.all([
    getParticipationSummary(id),
    listTenderInvitations(id),
    getBidComparison(id, sort, now),
  ]);
  const canAward = header.effectiveStatus === "CLOSED" && header.status === "CLOSED";

  return (
    <>
      <PageHeader
        back={{ href: `/admin/tenders/${id}`, label: header.referenceNumber }}
        eyebrow={<TenderStatusBadge status={header.effectiveStatus} />}
        title={comparison ? "Bid comparison" : "Bid participation"}
        description={`${header.title} · ${formatQuantity(header.quantity)} ${header.unit}`}
      />

      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[
          { label: "Invited", value: participation.invited },
          { label: "Viewed", value: participation.viewed },
          { label: "Bids received", value: participation.submitted },
          { label: "Deadline", value: formatDateTime(header.bidDeadline), small: true },
        ].map((s) => (
          <div key={s.label} className="rounded-xl border bg-card p-4 shadow-card">
            <p className="text-xs font-medium text-muted-foreground">{s.label}</p>
            <p className={cn("mt-1.5 font-semibold tabular", s.small ? "text-sm" : "text-2xl")}>{s.value}</p>
          </div>
        ))}
      </div>

      {header.award ? (
        <SectionCard
          className="mb-6 border-primary/25"
          title={
            <span className="flex items-center gap-2">
              <Award className="size-4 text-primary" /> Award record
            </span>
          }
        >
          <dl className="grid grid-cols-1 gap-5 text-sm sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <dt className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Selected vendor</dt>
              <dd className="mt-1 font-semibold">{header.award.vendor.businessName}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Awarded bid</dt>
              <dd className="mt-1 tabular">
                {formatPKR(header.award.bidVersion.totalPrice)} · v{header.award.bidVersion.versionNumber}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Award date</dt>
              <dd className="mt-1">{formatDateTime(header.award.awardedAt)}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Awarded by</dt>
              <dd className="mt-1">{header.award.awardedBy.name}</dd>
            </div>
            <div className="sm:col-span-2 lg:col-span-4">
              <dt className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Award note</dt>
              <dd className="mt-1 leading-relaxed whitespace-pre-line">{header.award.note}</dd>
            </div>
            <div className="sm:col-span-2 lg:col-span-4">
              {header.award.workOrder ? (
                <Link href={`/admin/work-orders/${header.award.workOrder.id}`} className={buttonVariants({ variant: "outline", size: "sm" })}>
                  View work order {header.award.workOrder.workOrderNumber}
                </Link>
              ) : (
                <Link href={`/admin/tenders/${id}/work-order`} className={buttonVariants({ size: "sm" })}>
                  Create work order
                </Link>
              )}
            </div>
          </dl>
        </SectionCard>
      ) : null}

      {comparison ? (
        <ComparisonTable tenderId={id} rows={comparison} sort={sort} canAward={canAward} />
      ) : (
        <SectionCard
          title={
            <span className="flex items-center gap-2">
              <Lock className="size-4 text-muted-foreground" /> Bids are sealed
            </span>
          }
          description="Prices and bid details open automatically when the deadline passes. Until then only participation is shown."
          action={
            header.bidDeadline && header.effectiveStatus === "PUBLISHED" ? (
              <Countdown deadline={header.bidDeadline.toISOString()} serverNow={now.toISOString()} className="text-sm" />
            ) : null
          }
          flush
        >
          {invitations.length === 0 ? (
            <EmptyState
              icon={Scale}
              title="No vendors invited"
              description="Invite approved vendors so they can submit bids."
              action={
                header.effectiveStatus === "PUBLISHED" ? (
                  <Link href={`/admin/tenders/${id}/invitations`} className={buttonVariants({ size: "sm" })}>
                    Manage invitations
                  </Link>
                ) : null
              }
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>Vendor</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Versions</TableHead>
                  <TableHead className="hidden md:table-cell">Last submission</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {invitations.map((inv) => (
                  <TableRow key={inv.id} className={inv.status === "WITHDRAWN" ? "opacity-60" : undefined}>
                    <TableCell className="font-medium">{inv.vendor.businessName}</TableCell>
                    <TableCell>
                      <InvitationStatusBadge status={inv.status} />
                    </TableCell>
                    <TableCell className="text-right tabular">{inv.bid?.versionCount ?? "—"}</TableCell>
                    <TableCell className="hidden text-sm text-muted-foreground md:table-cell">
                      {inv.bid ? formatDateTime(inv.bid.lastSubmittedAt) : "—"}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </SectionCard>
      )}
    </>
  );
}

function SortHeader({
  label,
  column,
  sort,
  className,
}: {
  label: string;
  column: NonNullable<ComparisonSort["sort"]>;
  sort: ComparisonSort;
  className?: string;
}) {
  const active = (sort.sort ?? "price") === column;
  const dir = active ? (sort.dir ?? "asc") : undefined;
  const nextDir = active && dir === "asc" ? "desc" : "asc";
  const Icon = !active ? ArrowUpDown : dir === "asc" ? ArrowUp : ArrowDown;
  return (
    <TableHead className={className} aria-sort={active ? (dir === "asc" ? "ascending" : "descending") : "none"}>
      <Link
        href={`?sort=${column}&dir=${nextDir}`}
        scroll={false}
        className={cn("inline-flex items-center gap-1 hover:text-foreground", active && "text-foreground")}
      >
        {label} <Icon className="size-3.5" />
      </Link>
    </TableHead>
  );
}

function ComparisonTable({
  tenderId,
  rows,
  sort,
  canAward,
}: {
  tenderId: string;
  rows: NonNullable<Awaited<ReturnType<typeof getBidComparison>>>;
  sort: ComparisonSort;
  canAward: boolean;
}) {
  if (rows.length === 0) {
    return (
      <SectionCard>
        <EmptyState icon={Scale} title="No bids were received" description="No invited vendor submitted a bid before the deadline." />
      </SectionCard>
    );
  }
  return (
    <SectionCard
      title={`Bids received · ${rows.length}`}
      description="Latest version of each bid. The lowest price is highlighted for reference only — the award is your decision based on price, quality, delivery and suitability."
      flush
    >
      <div className="overflow-x-auto">
        <Table className="min-w-[60rem]">
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead>Vendor</TableHead>
              <SortHeader label="Total price" column="price" sort={sort} className="text-right" />
              <TableHead className="w-[26%]">Material / quality</TableHead>
              <SortHeader label="Delivery" column="delivery" sort={sort} />
              <SortHeader label="Validity" column="validity" sort={sort} />
              <SortHeader label="Score" column="score" sort={sort} />
              <TableHead className="text-right">
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow
                key={r.bidId}
                data-testid="comparison-row"
                className={cn(r.isAwarded && "bg-accent/50 hover:bg-accent/60")}
              >
                <TableCell className="align-top">
                  <Link href={`/admin/tenders/${tenderId}/bids/${r.bidId}`} className="font-medium hover:text-primary">
                    {r.vendor.businessName}
                  </Link>
                  <p className="text-xs text-muted-foreground">
                    {r.vendor.city} · v{r.versionCount} · {formatDateTime(r.lastSubmittedAt)}
                  </p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {r.isAwarded ? (
                      <span className="inline-flex h-5 items-center gap-1 rounded-full bg-primary px-2 text-[0.7rem] font-medium text-primary-foreground">
                        <Award className="size-3" /> Selected
                      </span>
                    ) : null}
                    {r.vendor.status !== "APPROVED" ? (
                      <VendorStatusBadge status={r.vendor.status} className="h-5 text-[0.7rem]" />
                    ) : null}
                  </div>
                </TableCell>
                <TableCell className="text-right align-top">
                  <p className="font-semibold tabular">{formatPKR(r.totalPrice)}</p>
                  <p className="text-xs text-muted-foreground tabular">{formatPKR(r.unitPrice)} / unit</p>
                  {r.isLowest ? (
                    <span className="mt-1.5 inline-flex h-5 items-center gap-1 rounded-full bg-success-soft px-2 text-[0.7rem] font-medium text-success ring-1 ring-success/15 ring-inset">
                      <TrendingDown className="size-3" /> Lowest price
                    </span>
                  ) : null}
                </TableCell>
                <TableCell className="align-top text-sm whitespace-normal">
                  <p className="line-clamp-3">{r.materialDescription}</p>
                  {r.brandSpecification ? <p className="mt-1 text-xs text-muted-foreground">Brand: {r.brandSpecification}</p> : null}
                  {r.notes ? <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">Note: {r.notes}</p> : null}
                </TableCell>
                <TableCell className="align-top text-sm whitespace-nowrap">{pluralDays(r.deliveryDays)}</TableCell>
                <TableCell className="align-top text-sm whitespace-nowrap">{pluralDays(r.priceValidityDays)}</TableCell>
                <TableCell className="align-top">
                  {r.evaluation ? (
                    <span className="text-sm font-semibold tabular">
                      {r.evaluation.average}
                      <span className="font-normal text-muted-foreground"> / 5</span>
                    </span>
                  ) : (
                    <span className="text-xs text-muted-foreground">Not evaluated</span>
                  )}
                </TableCell>
                <TableCell className="text-right align-top">
                  <div className="flex justify-end gap-1.5">
                    {canAward && r.vendor.status === "APPROVED" ? (
                      <AwardDialog
                        tenderId={tenderId}
                        isLowest={r.isLowest}
                        bid={{
                          bidId: r.bidId,
                          vendorName: r.vendor.businessName,
                          totalPrice: r.totalPrice,
                          deliveryDays: r.deliveryDays,
                          versionNumber: r.versionCount,
                        }}
                      />
                    ) : null}
                    <Link
                      href={`/admin/tenders/${tenderId}/bids/${r.bidId}`}
                      className={buttonVariants({ variant: "ghost", size: "sm" })}
                      aria-label={`Evaluate ${r.vendor.businessName}`}
                    >
                      {canAward ? "Evaluate" : "Details"} <ChevronRight />
                    </Link>
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </SectionCard>
  );
}
