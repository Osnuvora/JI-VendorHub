import { AppShell } from "@/components/layout/app-shell";
import { requireAdmin } from "@/lib/auth/dal";
import { db } from "@/lib/db";
import { countUnreadNotifications } from "@/server/notifications/queries";

export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  const admin = await requireAdmin();
  const [pendingVendors, completionSubmitted, unreadNotifications] = await Promise.all([
    db.vendorProfile.count({ where: { status: "PENDING" } }),
    db.workOrder.count({ where: { status: "COMPLETION_SUBMITTED" } }),
    // Own notifications only (user id from the verified session).
    countUnreadNotifications(admin.id),
  ]);

  return (
    <AppShell
      role="ADMIN"
      user={{ id: admin.id, name: admin.name, email: admin.email }}
      badges={{ pendingVendors, completionSubmitted }}
      unreadNotifications={unreadNotifications}
    >
      {children}
    </AppShell>
  );
}
