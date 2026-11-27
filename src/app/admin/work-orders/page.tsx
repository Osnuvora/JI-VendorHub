import { ClipboardList, SearchX } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { EmptyState } from "@/components/shared/empty-state";
import { ListToolbar } from "@/components/shared/list-toolbar";
import { PageHeader } from "@/components/shared/page-header";
import { Pagination } from "@/components/shared/pagination";
import { WORK_ORDER_STATUS_LABEL, WorkOrderStatusBadge } from "@/components/shared/status-badge";
import { Progress } from "@/components/ui/progress";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireAdmin } from "@/lib/auth/dal";
import { WORK_ORDER_STATUSES } from "@/lib/constants";
import { formatDate } from "@/lib/datetime";
import { formatPKR } from "@/lib/money";
import { workOrderListQuerySchema } from "@/lib/validations/work-order";
import { listWorkOrders } from "@/server/work-orders/queries";

export const metadata: Metadata = { title: "Work orders" };

export default async function WorkOrdersPage({ searchParams }: PageProps<"/admin/work-orders">) {
  await requireAdmin();
  const query = workOrderListQuerySchema.parse(await searchParams);
  const data = await listWorkOrders(query);
  const tabs = [
    { value: undefined, label: "All", count: data.allCount },
    ...WORK_ORDER_STATUSES.map((s) => ({ value: s, label: WORK_ORDER_STATUS_LABEL[s], count: data.statusCounts[s] })),
  ];
  const filtered = Boolean(query.q || query.status);

  return (
    <>
      <PageHeader title="Work orders" description="Issued work, vendor acceptance, progress and completion verification." />
      <div className="overflow-hidden rounded-xl border bg-card shadow-card">
        <ListToolbar tabs={tabs} placeholder="Search number, tender, vendor…" />
        {data.rows.length === 0 ? (
          filtered ? (
            <EmptyState icon={SearchX} title="No work orders match your filters" description="Try a different search term or status." />
          ) : (
            <EmptyState
              icon={ClipboardList}
              title="No work orders yet"
              description="After you award a tender, issue a work order to the selected vendor from the tender page."
            />
          )
        ) : (
          <>
            <div className="hidden md:block">
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead>Work order</TableHead>
                    <TableHead>Vendor</TableHead>
                    <TableHead className="text-right">Awarded price</TableHead>
                    <TableHead>Due</TableHead>
                    <TableHead className="w-32">Progress</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.rows.map((w) => (
                    <TableRow key={w.id} className="relative">
                      <TableCell className="max-w-72">
                        <Link href={`/admin/work-orders/${w.id}`} className="font-mono text-sm font-medium after:absolute after:inset-0 hover:text-primary">
                          {w.workOrderNumber}
                        </Link>
                        <span className="block truncate text-xs text-muted-foreground">
                          {w.tenderReference} · {w.tenderTitle}
                        </span>
                      </TableCell>
                      <TableCell className="text-sm">{w.vendor.businessName}</TableCell>
                      <TableCell className="text-right text-sm font-medium tabular">{formatPKR(w.awardedPrice)}</TableCell>
                      <TableCell className="text-sm tabular">{formatDate(w.requiredCompletionDate, { dateOnly: true })}</TableCell>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <Progress value={w.progressPercent} className="h-1.5" aria-label={`${w.progressPercent}% complete`} />
                          <span className="w-9 text-right text-xs text-muted-foreground tabular">{w.progressPercent}%</span>
                        </div>
                      </TableCell>
                      <TableCell>
                        <WorkOrderStatusBadge status={w.status} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            <ul className="divide-y md:hidden">
              {data.rows.map((w) => (
                <li key={w.id}>
                  <Link href={`/admin/work-orders/${w.id}`} className="block px-5 py-4 hover:bg-muted/40">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-mono text-sm font-medium">{w.workOrderNumber}</p>
                        <p className="truncate text-xs text-muted-foreground">{w.vendor.businessName}</p>
                      </div>
                      <WorkOrderStatusBadge status={w.status} />
                    </div>
                    <p className="mt-2 text-xs text-muted-foreground">
                      {formatPKR(w.awardedPrice)} · Due {formatDate(w.requiredCompletionDate, { dateOnly: true })} · {w.progressPercent}%
                    </p>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
        <Pagination page={data.page} pageCount={data.pageCount} total={data.total} pathname="/admin/work-orders" params={{ q: query.q, status: query.status }} />
      </div>
    </>
  );
}
