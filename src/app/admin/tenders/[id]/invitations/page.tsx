import { CalendarClock, MailPlus, Users } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";

import { Countdown } from "@/components/bids/countdown";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { InvitationStatusBadge, TenderStatusBadge, VendorStatusBadge } from "@/components/shared/status-badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireAdmin } from "@/lib/auth/dal";
import { formatDateTime } from "@/lib/datetime";
import { getTenderBiddingHeader } from "@/server/bids/admin-queries";
import { listActiveCategories } from "@/server/categories/queries";
import { listInvitableVendors, listTenderInvitations } from "@/server/invitations/queries";
import { getDbNow } from "@/server/clock";
import { ensureDueTendersClosed } from "@/server/tenders/closure";

import { InvitePanel } from "./invite-panel";
import { WithdrawInvitationButton } from "./withdraw-button";

export const metadata: Metadata = { title: "Invitations" };

const querySchema = z.object({ category: z.string().max(64).optional().catch(undefined) });

export default async function TenderInvitationsPage({ params, searchParams }: PageProps<"/admin/tenders/[id]/invitations">) {
  await requireAdmin();
  const { id } = await params;
  const query = querySchema.parse(await searchParams);
  await ensureDueTendersClosed();

  const now = await getDbNow();
  const header = await getTenderBiddingHeader(id, now);
  if (!header || header.status === "DRAFT") notFound();

  const open = header.effectiveStatus === "PUBLISHED";
  const categoryId = query.category ?? header.category.id;
  const [invitations, categories, vendors] = await Promise.all([
    listTenderInvitations(id),
    open ? listActiveCategories() : Promise.resolve([]),
    open ? listInvitableVendors(id, { categoryId: categoryId === "all" ? undefined : categoryId }) : Promise.resolve([]),
  ]);
  const live = invitations.filter((i) => i.status !== "WITHDRAWN");

  return (
    <>
      <PageHeader
        back={{ href: `/admin/tenders/${id}`, label: header.referenceNumber }}
        eyebrow={<TenderStatusBadge status={header.effectiveStatus} />}
        title="Invitations"
        description={header.title}
      />

      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        <SectionCard
          title={`Invited vendors · ${live.length}`}
          description="Invitations can be removed until the vendor submits a bid."
          flush
        >
          {invitations.length === 0 ? (
            <EmptyState icon={Users} title="No vendors invited yet" description="Select approved vendors from the list to invite them." />
          ) : (
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>Vendor</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="hidden md:table-cell">Invited</TableHead>
                  <TableHead className="w-10">
                    <span className="sr-only">Actions</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {invitations.map((inv) => (
                  <TableRow key={inv.id} className={inv.status === "WITHDRAWN" ? "opacity-60" : undefined}>
                    <TableCell>
                      <p className="font-medium">{inv.vendor.businessName}</p>
                      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        {inv.vendor.city}
                        {inv.vendor.status !== "APPROVED" ? <VendorStatusBadge status={inv.vendor.status} className="h-5 text-[0.7rem]" /> : null}
                      </p>
                    </TableCell>
                    <TableCell>
                      <InvitationStatusBadge status={inv.status} />
                      {inv.bid && inv.bid.versionCount > 1 ? (
                        <p className="mt-1 text-xs text-muted-foreground">{inv.bid.versionCount} versions</p>
                      ) : null}
                    </TableCell>
                    <TableCell className="hidden text-sm text-muted-foreground md:table-cell">
                      {formatDateTime(inv.invitedAt)}
                      <span className="block text-xs">by {inv.invitedBy.name}</span>
                    </TableCell>
                    <TableCell>
                      {open && (inv.status === "INVITED" || inv.status === "VIEWED") ? (
                        <WithdrawInvitationButton invitationId={inv.id} vendorName={inv.vendor.businessName} />
                      ) : null}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </SectionCard>

        <div className="flex min-w-0 flex-col gap-6">
          {open ? (
            <>
              {header.bidDeadline ? (
                <div className="flex items-center justify-between gap-3 rounded-xl border bg-card px-5 py-4 text-sm shadow-card">
                  <span className="flex items-center gap-2 text-muted-foreground">
                    <CalendarClock className="size-4" /> Closes {formatDateTime(header.bidDeadline)}
                  </span>
                  <Countdown deadline={header.bidDeadline.toISOString()} serverNow={now.toISOString()} />
                </div>
              ) : null}
              <InvitePanel
                tenderId={id}
                vendors={vendors}
                categories={categories.map((c) => ({ id: c.id, name: c.name }))}
                categoryId={categoryId}
              />
            </>
          ) : (
            <SectionCard>
              <EmptyState
                icon={MailPlus}
                title="Invitations are closed"
                description="New invitations are only possible while the tender is open for bids."
                className="py-8"
              />
            </SectionCard>
          )}
        </div>
      </div>
    </>
  );
}
