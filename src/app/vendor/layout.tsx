import { AppShell } from "@/components/layout/app-shell";
import { requireVendor } from "@/lib/auth/dal";
import { db } from "@/lib/db";
import { countUnreadNotifications } from "@/server/notifications/queries";

export default async function VendorLayout({ children }: LayoutProps<"/vendor">) {
  const vendor = await requireVendor();
  // Own work orders and notifications only (ids from the verified session).
  const [workOrdersToAccept, unreadNotifications] = await Promise.all([
    db.workOrder.count({ where: { vendorId: vendor.vendorProfileId, status: "ISSUED" } }),
    countUnreadNotifications(vendor.id),
  ]);
  return (
    <AppShell
      role="VENDOR"
      user={{ id: vendor.id, name: vendor.name, email: vendor.email }}
      badges={{ workOrdersToAccept }}
      unreadNotifications={unreadNotifications}
    >
      {children}
    </AppShell>
  );
}
