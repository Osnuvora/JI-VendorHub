import { Bell } from "lucide-react";
import Link from "next/link";

import { cn } from "@/lib/utils";
import { countUnreadNotifications } from "@/server/notifications/queries";

/** Header bell with the unread count for the signed-in user (server-rendered). */
export async function NotificationBell({ userId }: { userId: string }) {
  const unread = await countUnreadNotifications(userId);
  const label = unread ? `Notifications, ${unread} unread` : "Notifications";
  return (
    <Link
      href="/notifications"
      aria-label={label}
      title={label}
      className="relative flex size-9 items-center justify-center rounded-lg text-muted-foreground transition-colors outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <Bell className="size-[1.15rem]" />
      {unread ? (
        <span
          className={cn(
            "absolute top-1 right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[0.65rem] font-semibold text-white tabular ring-2 ring-background",
          )}
        >
          {unread > 99 ? "99+" : unread}
        </span>
      ) : null}
    </Link>
  );
}
