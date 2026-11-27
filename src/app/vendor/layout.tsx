import { AppShell } from "@/components/layout/app-shell";
import { requireVendor } from "@/lib/auth/dal";
import { db } from "@/lib/db";

export default async function VendorLayout({ children }: LayoutProps<"/vendor">) {
  const vendor = await requireVendor();
  // Own work orders only (profile id from the verified session).
  const workOrdersToAccept = await db.workOrder.count({ where: { vendorId: vendor.vendorProfileId, status: "ISSUED" } });
  return (
    <AppShell role="VENDOR" user={{ id: vendor.id, name: vendor.name, email: vendor.email }} badges={{ workOrdersToAccept }}>
      {children}
    </AppShell>
  );
}
