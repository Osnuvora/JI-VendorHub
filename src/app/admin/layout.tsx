import { AppShell } from "@/components/layout/app-shell";
import { requireAdmin } from "@/lib/auth/dal";
import { db } from "@/lib/db";

export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  const admin = await requireAdmin();
  const [pendingVendors, completionSubmitted] = await Promise.all([
    db.vendorProfile.count({ where: { status: "PENDING" } }),
    db.workOrder.count({ where: { status: "COMPLETION_SUBMITTED" } }),
  ]);

  return (
    <AppShell role="ADMIN" user={{ id: admin.id, name: admin.name, email: admin.email }} badges={{ pendingVendors, completionSubmitted }}>
      {children}
    </AppShell>
  );
}
