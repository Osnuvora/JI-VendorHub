import { History, Mail, MapPin, PencilLine, Phone, Tags } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { ActivityList } from "@/components/shared/activity-list";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { DetailList, SectionCard } from "@/components/shared/section-card";
import { CategoryChip, VendorStatusBadge } from "@/components/shared/status-badge";
import { buttonVariants } from "@/components/ui/button";
import { requireAdmin } from "@/lib/auth/dal";
import { formatDate, formatDateTime } from "@/lib/datetime";
import { getVendorForAdmin } from "@/server/vendors/queries";
import { ScoreRow } from "@/components/work-orders/rating-display";
import { getVendorRatingSummary } from "@/server/work-orders/queries";

import { VendorStatusActions } from "./vendor-status-actions";

export const metadata: Metadata = { title: "Vendor profile" };

export default async function VendorDetailPage({ params }: PageProps<"/admin/vendors/[id]">) {
  await requireAdmin();
  const { id } = await params;
  const vendor = await getVendorForAdmin(id);
  if (!vendor) notFound();

  return (
    <>
      <PageHeader
        back={{ href: "/admin/vendors", label: "All vendors" }}
        eyebrow={<VendorStatusBadge status={vendor.status} />}
        title={vendor.businessName}
        description={`Registered ${formatDate(vendor.createdAt)} · ${vendor.city}`}
        actions={
          <>
            <Link href={`/admin/vendors/${vendor.id}/edit`} className={buttonVariants({ variant: "outline" })}>
              <PencilLine /> Edit details
            </Link>
            <VendorStatusActions vendorId={vendor.id} businessName={vendor.businessName} status={vendor.status} />
          </>
        }
      />

      {vendor.statusReason && (vendor.status === "REJECTED" || vendor.status === "SUSPENDED") ? (
        <div className="mb-6 rounded-xl border border-destructive/15 bg-danger-soft px-5 py-4 text-sm">
          <p className="font-medium text-destructive">
            {vendor.status === "REJECTED" ? "Rejection reason" : "Suspension reason"}
          </p>
          <p className="mt-1 text-foreground/80">{vendor.statusReason}</p>
          {vendor.reviewedAt ? (
            <p className="mt-2 text-xs text-muted-foreground">
              {vendor.reviewedBy?.name ?? "An administrator"} · {formatDateTime(vendor.reviewedAt)}
            </p>
          ) : null}
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-6">
          <SectionCard title="Business profile">
            <DetailList
              items={[
                { label: "Business name", value: vendor.businessName },
                { label: "NTN", value: vendor.ntn || <span className="text-muted-foreground">Not provided</span> },
                { label: "Business address", value: vendor.address, wide: true },
                { label: "Description", value: vendor.description, wide: true },
              ]}
            />
          </SectionCard>

          <SectionCard title="Service categories" description="Categories this vendor is registered to supply.">
            {vendor.categories.length === 0 ? (
              <EmptyState icon={Tags} title="No categories assigned" className="py-6" />
            ) : (
              <div className="flex flex-wrap gap-2">
                {vendor.categories.map(({ category }) => (
                  <CategoryChip
                    key={category.id}
                    name={category.isActive ? category.name : `${category.name} (inactive)`}
                    className="h-7 px-2.5 text-sm"
                  />
                ))}
              </div>
            )}
          </SectionCard>
        </div>

        <div className="flex min-w-0 flex-col gap-6">
          <SectionCard title="Contact">
            <div className="space-y-4">
              <p className="text-sm font-medium">{vendor.contactPerson}</p>
              <ul className="space-y-3 text-sm">
                <li className="flex items-center gap-2.5">
                  <Mail className="size-4 text-muted-foreground" />
                  <a href={`mailto:${vendor.user.email}`} className="truncate text-primary hover:underline">{vendor.user.email}</a>
                </li>
                <li className="flex items-center gap-2.5">
                  <Phone className="size-4 text-muted-foreground" />
                  <a href={`tel:${vendor.phone.replace(/[^\d+]/g, "")}`} className="hover:underline">{vendor.phone}</a>
                </li>
                <li className="flex items-start gap-2.5">
                  <MapPin className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                  <span>{vendor.city}</span>
                </li>
              </ul>
              <div className="border-t pt-4 text-xs text-muted-foreground">
                Last sign-in: {vendor.user.lastLoginAt ? formatDateTime(vendor.user.lastLoginAt) : "Never"}
              </div>
            </div>
          </SectionCard>

          <VendorRatingCard vendorId={vendor.id} />

          <SectionCard title="History">
            {vendor.history.length === 0 ? (
              <EmptyState icon={History} title="No history yet" className="py-6" />
            ) : (
              <ActivityList items={vendor.history} compact />
            )}
          </SectionCard>
        </div>
      </div>
    </>
  );
}

async function VendorRatingCard({ vendorId }: { vendorId: string }) {
  const r = await getVendorRatingSummary(vendorId);
  return (
    <SectionCard title="Performance rating" description="Average over completed, rated work orders.">
      {r.overall ? (
        <div className="space-y-3">
          <div className="flex items-baseline justify-between">
            <p className="text-3xl font-semibold tabular">
              {r.overall}
              <span className="text-base font-normal text-muted-foreground"> / 5</span>
            </p>
            <p className="text-xs text-muted-foreground">
              {r.count} rating{r.count === 1 ? "" : "s"}
            </p>
          </div>
          <ScoreRow label="Work quality" value={r.quality!} />
          <ScoreRow label="Timeliness" value={r.timeliness!} />
          <ScoreRow label="Communication" value={r.communication!} />
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">No completed work orders have been rated yet.</p>
      )}
    </SectionCard>
  );
}
