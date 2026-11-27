import { ClipboardList, Lock } from "lucide-react";
import type { Metadata } from "next";

import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { VendorWorkOrderList } from "@/components/work-orders/vendor-work-order-list";
import { requireVendor } from "@/lib/auth/dal";
import { listVendorWorkOrders } from "@/server/work-orders/queries";

export const metadata: Metadata = { title: "Work orders" };

export default async function VendorWorkOrdersPage() {
  const vendor = await requireVendor();
  if (vendor.vendorStatus !== "APPROVED") {
    return (
      <>
        <PageHeader title="Work orders" />
        <div className="rounded-xl border bg-card shadow-card">
          <EmptyState icon={Lock} title="Work orders are available to approved vendors" description="Please contact the procurement office." />
        </div>
      </>
    );
  }
  const items = await listVendorWorkOrders(vendor.vendorProfileId);
  return (
    <>
      <PageHeader title="Work orders" description="Work awarded to you. Accept new work orders, report progress and submit completion." />
      <div className="overflow-hidden rounded-xl border bg-card shadow-card">
        {items.length === 0 ? (
          <EmptyState icon={ClipboardList} title="No work orders yet" description="When you are awarded a tender, its work order will appear here." />
        ) : (
          <VendorWorkOrderList items={items} />
        )}
      </div>
    </>
  );
}
