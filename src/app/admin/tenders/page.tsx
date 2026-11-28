import { Archive, FileText, Paperclip, Plus, SearchX } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { EmptyState } from "@/components/shared/empty-state";
import { ListToolbar } from "@/components/shared/list-toolbar";
import { PageHeader } from "@/components/shared/page-header";
import { Pagination } from "@/components/shared/pagination";
import { TENDER_STATUS_LABEL, TenderStatusBadge } from "@/components/shared/status-badge";
import { TenderLifecycleActions } from "@/components/tenders/tender-lifecycle-actions";
import { buttonVariants } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireAdmin } from "@/lib/auth/dal";
import { TENDER_STATUSES } from "@/lib/constants";
import { formatDateTime } from "@/lib/datetime";
import { formatQuantity } from "@/lib/format";
import { archiveBlockReason, deleteBlockReason, editBlockReason } from "@/lib/tender-lifecycle";
import { tenderListQuerySchema } from "@/lib/validations/tender";
import { getDbNow } from "@/server/clock";
import { ensureDueTendersClosed } from "@/server/tenders/closure";
import { listTenders } from "@/server/tenders/queries";

export const metadata: Metadata = { title: "Tenders" };

export default async function TendersPage({ searchParams }: PageProps<"/admin/tenders">) {
  await requireAdmin();
  const query = tenderListQuerySchema.parse(await searchParams);
  await ensureDueTendersClosed();
  const [data, now] = await Promise.all([listTenders(query), getDbNow()]);

  const tabs = [
    { value: undefined, label: "All", count: data.allCount },
    ...TENDER_STATUSES.map((s) => ({ value: s, label: TENDER_STATUS_LABEL[s], count: data.statusCounts[s] })),
    { value: "ARCHIVED", label: "Archived", count: data.archivedCount },
  ];
  const archivedView = query.status === "ARCHIVED";
  const actionsFor = (t: (typeof data.rows)[number]) => (
    <TenderLifecycleActions
      tenderId={t.id}
      referenceNumber={t.referenceNumber}
      archived={t.archivedAt !== null}
      editHref={
        editBlockReason({ status: t.status, archived: t.archivedAt !== null, deadlinePassed: t.bidDeadline !== null && t.bidDeadline <= now })
          ? null
          : `/admin/tenders/${t.id}/edit`
      }
      archiveBlock={archiveBlockReason({ status: t.status, archived: t.archivedAt !== null, activeWorkOrders: t.activeWorkOrders })}
      deleteBlock={deleteBlockReason({
        status: t.status,
        everPublished: t.publishedAt !== null,
        bids: t._count.bids,
        invitations: t._count.invitations,
        hasAward: t.hasAward,
        workOrders: t._count.workOrders,
      })}
    />
  );
  const filtered = Boolean(query.q || query.status);
  const newButton = (
    <Link href="/admin/tenders/new" className={buttonVariants()}>
      <Plus /> New tender
    </Link>
  );

  return (
    <>
      <PageHeader title="Tenders" description="Create and publish tenders, then evaluate and award sealed bids from approved vendors." actions={newButton} />

      <div className="overflow-hidden rounded-xl border bg-card shadow-card">
        <ListToolbar tabs={tabs} placeholder="Search title, reference, location…" />

        {data.rows.length === 0 ? (
          archivedView && !query.q ? (
            <EmptyState icon={Archive} title="No archived tenders" description="Archive finished, cancelled or unused tenders to keep this list focused. Archived tenders are hidden from vendors." />
          ) : filtered ? (
            <EmptyState icon={SearchX} title="No tenders match your filters" description="Try a different search term or status." />
          ) : (
            <EmptyState
              icon={FileText}
              title="No tenders yet"
              description="Create your first tender as a draft, attach documents and publish it when ready."
              action={newButton}
            />
          )
        ) : (
          <>
            <div className="hidden md:block">
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead>Tender</TableHead>
                    <TableHead>Category</TableHead>
                    <TableHead className="text-right">Quantity</TableHead>
                    <TableHead>Bid deadline</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="w-12"><span className="sr-only">Actions</span></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.rows.map((t) => {
                    return (
                      <TableRow key={t.id} className="relative">
                        <TableCell className="max-w-80">
                          <Link href={`/admin/tenders/${t.id}`} className="font-medium after:absolute after:inset-0 hover:text-primary">
                            <span className="block truncate">{t.title}</span>
                          </Link>
                          <span className="flex items-center gap-2 font-mono text-xs text-muted-foreground">
                            {t.referenceNumber}
                            {t._count.documents ? (
                              <span className="inline-flex items-center gap-0.5 font-sans">
                                <Paperclip className="size-3" /> {t._count.documents}
                              </span>
                            ) : null}
                          </span>
                        </TableCell>
                        <TableCell className="text-sm">{t.category.name}</TableCell>
                        <TableCell className="text-right text-sm tabular">
                          {formatQuantity(t.quantity)} <span className="text-muted-foreground">{t.unit}</span>
                        </TableCell>
                        <TableCell className="text-sm tabular">
                          {formatDateTime(t.bidDeadline)}
                        </TableCell>
                        <TableCell>
                          <TenderStatusBadge status={t.status} />
                        </TableCell>
                        <TableCell className="relative z-10 text-right">{actionsFor(t)}</TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
            <ul className="divide-y md:hidden">
              {data.rows.map((t) => (
                <li key={t.id} className="relative">
                  <div className="absolute top-3 right-3 z-10">{actionsFor(t)}</div>
                  <Link href={`/admin/tenders/${t.id}`} className="block py-4 pr-14 pl-5 hover:bg-muted/40">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate font-medium">{t.title}</p>
                        <p className="font-mono text-xs text-muted-foreground">{t.referenceNumber}</p>
                      </div>
                      <TenderStatusBadge status={t.status} />
                    </div>
                    <p className="mt-2 text-xs text-muted-foreground">
                      {t.category.name} · Deadline {formatDateTime(t.bidDeadline)}
                    </p>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}

        <Pagination page={data.page} pageCount={data.pageCount} total={data.total} pathname="/admin/tenders" params={{ q: query.q, status: query.status }} />
      </div>
    </>
  );
}
