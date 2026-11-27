import { AppShell } from "@/components/layout/app-shell";
import { requireUser } from "@/lib/auth/dal";
import { countUnreadNotifications } from "@/server/notifications/queries";

export default async function NotificationsLayout({ children }: LayoutProps<"/notifications">) {
  const user = await requireUser();
  const unreadNotifications = await countUnreadNotifications(user.id);
  return (
    <AppShell role={user.role} user={{ id: user.id, name: user.name, email: user.email }} unreadNotifications={unreadNotifications}>
      {children}
    </AppShell>
  );
}
