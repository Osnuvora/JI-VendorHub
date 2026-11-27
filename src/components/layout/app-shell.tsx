import type { ReactNode } from "react";

import { Logo } from "@/components/brand/logo";
import { MobileNav } from "@/components/layout/mobile-nav";
import { NotificationBell } from "@/components/layout/notification-bell";
import { SidebarNav, type ShellRole } from "@/components/layout/sidebar-nav";
import { UserMenu } from "@/components/layout/user-menu";
import { ORG_NAME } from "@/lib/constants";

export function AppShell({
  role,
  user,
  badges,
  unreadNotifications,
  children,
}: {
  role: ShellRole;
  user: { id: string; name: string; email: string };
  badges?: Record<string, number>;
  /** Signed-in user's unread count, fetched by the layout in parallel with its other queries. */
  unreadNotifications: number;
  children: ReactNode;
}) {
  const roleLabel = role === "ADMIN" ? "Administrator" : "Vendor";
  return (
    <div className="flex min-h-svh">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col gap-8 border-r border-sidebar-border bg-sidebar px-3 py-5 text-sidebar-foreground lg:flex">
        <Logo tone="inverse" className="px-2" />
        <SidebarNav role={role} badges={badges} />
        <p className="px-3 text-[0.7rem] leading-relaxed text-sidebar-muted/80">{ORG_NAME}</p>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col lg:pl-64">
        <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b bg-background/85 px-4 backdrop-blur supports-[backdrop-filter]:bg-background/70 sm:px-6 lg:px-10">
          <MobileNav role={role} badges={badges} />
          <div className="lg:hidden">
            <Logo />
          </div>
          <div className="ml-auto flex items-center gap-1.5">
            <NotificationBell unread={unreadNotifications} />
            <UserMenu name={user.name} email={user.email} roleLabel={roleLabel} />
          </div>
        </header>
        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6 lg:px-10 lg:py-10">{children}</main>
      </div>
    </div>
  );
}
