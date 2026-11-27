import { Building2, SearchX } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { EmptyState } from "@/components/shared/empty-state";
import { ListToolbar } from "@/components/shared/list-toolbar";
import { PageHeader } from "@/components/shared/page-header";
import { Pagination } from "@/components/shared/pagination";
import { CategoryChip, VENDOR_STATUS_LABEL, VendorStatusBadge } from "@/components/shared/status-badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireAdmin } from "@/lib/auth/dal";
import { VENDOR_STATUSES } from "@/lib/constants";
import { formatDate } from "@/lib/datetime";
import { vendorListQuerySchema } from "@/lib/validations/vendor";
import { listVendors } from "@/server/vendors/queries";

export const metadata: Metadata = { title: "Vendors" };

export default async function VendorsPage({ searchParams }: PageProps<"/admin/vendors">) {
  await requireAdmin();
  const query = vendorListQuerySchema.parse(await searchParams);
  const data = await listVendors(query);

  const tabs = [
    { value: undefined, label: "All", count: data.allCount },
    ...VENDOR_STATUSES.map((s) => ({ value: s, label: VENDOR_STATUS_LABEL[s], count: data.statusCounts[s] })),
  ];
  const filtered = Boolean(query.q || query.status);

  return (
    <>
      <PageHeader title="Vendors" description="Review applications and manage approved suppliers." />

      <div className="overflow-hidden rounded-xl border bg-card shadow-card">
        <ListToolbar tabs={tabs} placeholder="Search name, email, phone, city…" />

        {data.rows.length === 0 ? (
          filtered ? (
            <EmptyState icon={SearchX} title="No vendors match your filters" description="Try a different search term or status." />
          ) : (
            <EmptyState
              icon={Building2}
              title="No vendors yet"
              description="Vendor applications submitted through the registration page will appear here."
            />
          )
        ) : (
          <>
            {/* Desktop table */}
            <div className="hidden md:block">
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead>Business</TableHead>
                    <TableHead>Contact</TableHead>
                    <TableHead>Categories</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Registered</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.rows.map((v) => (
                    <TableRow key={v.id} className="relative">
                      <TableCell className="max-w-64">
                        <Link href={`/admin/vendors/${v.id}`} className="font-medium text-foreground after:absolute after:inset-0 hover:text-primary">
                          <span className="block truncate">{v.businessName}</span>
                        </Link>
                        <span className="text-xs text-muted-foreground">{v.city}</span>
                      </TableCell>
                      <TableCell className="max-w-56">
                        <span className="block truncate text-sm">{v.contactPerson}</span>
                        <span className="block truncate text-xs text-muted-foreground">{v.user.email}</span>
                      </TableCell>
                      <TableCell>
                        <div className="flex max-w-72 flex-wrap gap-1">
                          {v.categories.slice(0, 3).map((c) => (
                            <CategoryChip key={c.category.id} name={c.category.name} />
                          ))}
                          {v.categories.length > 3 ? (
                            <span className="text-xs text-muted-foreground">+{v.categories.length - 3}</span>
                          ) : null}
                        </div>
                      </TableCell>
                      <TableCell>
                        <VendorStatusBadge status={v.status} />
                      </TableCell>
                      <TableCell className="text-right text-sm text-muted-foreground tabular">{formatDate(v.createdAt)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            {/* Mobile list */}
            <ul className="divide-y md:hidden">
              {data.rows.map((v) => (
                <li key={v.id}>
                  <Link href={`/admin/vendors/${v.id}`} className="block px-5 py-4 hover:bg-muted/40">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate font-medium">{v.businessName}</p>
                        <p className="truncate text-xs text-muted-foreground">
                          {v.contactPerson} · {v.city}
                        </p>
                      </div>
                      <VendorStatusBadge status={v.status} />
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1">
                      {v.categories.slice(0, 3).map((c) => (
                        <CategoryChip key={c.category.id} name={c.category.name} />
                      ))}
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}

        <Pagination
          page={data.page}
          pageCount={data.pageCount}
          total={data.total}
          pathname="/admin/vendors"
          params={{ q: query.q, status: query.status }}
        />
      </div>
    </>
  );
}
