import { AppShell } from "@/components/layout/app-shell";
import { requireUser } from "@/lib/auth/dal";

export default async function NotificationsLayout({ children }: LayoutProps<"/notifications">) {
  const user = await requireUser();
  return (
    <AppShell role={user.role} user={{ id: user.id, name: user.name, email: user.email }}>
      {children}
    </AppShell>
  );
}
