import {
  FilePenLine,
  Award,
  BadgeCheck,
  Ban,
  Bell,
  CheckCheck,
  ClipboardList,
  Clock,
  Gavel,
  Hammer,
  MailPlus,
  PencilLine,
  Send,
  Star,
  Undo2,
  XCircle,
  type LucideIcon,
} from "lucide-react";
import type { Metadata } from "next";

import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import type { NotificationType } from "@/generated/prisma/enums";
import { requireUser } from "@/lib/auth/dal";
import { formatDateTime, formatRelative } from "@/lib/datetime";
import { cn } from "@/lib/utils";
import { listNotifications } from "@/server/notifications/queries";

import { MarkAllReadButton, NotificationLink } from "./notification-controls";

export const metadata: Metadata = { title: "Notifications" };

const ICON: Record<NotificationType, { icon: LucideIcon; tone: string }> = {
  INVITATION: { icon: MailPlus, tone: "bg-info-soft text-info" },
  TENDER_CANCELLED: { icon: Ban, tone: "bg-danger-soft text-destructive" },
  TENDER_AMENDED: { icon: FilePenLine, tone: "bg-warning-soft text-warning" },
  BID_SUBMITTED: { icon: Gavel, tone: "bg-success-soft text-success" },
  BID_REVISED: { icon: PencilLine, tone: "bg-info-soft text-info" },
  DEADLINE_PASSED: { icon: Clock, tone: "bg-warning-soft text-warning" },
  AWARDED: { icon: Award, tone: "bg-primary/10 text-primary" },
  NOT_SELECTED: { icon: XCircle, tone: "bg-muted text-muted-foreground" },
  TENDER_CONCLUDED: { icon: CheckCheck, tone: "bg-muted text-muted-foreground" },
  WORK_ORDER_ISSUED: { icon: ClipboardList, tone: "bg-info-soft text-info" },
  WORK_ORDER_CANCELLED: { icon: Ban, tone: "bg-danger-soft text-destructive" },
  WORK_ORDER_RESPONSE: { icon: ClipboardList, tone: "bg-info-soft text-info" },
  WORK_PROGRESS: { icon: Hammer, tone: "bg-warning-soft text-warning" },
  COMPLETION_SUBMITTED: { icon: Send, tone: "bg-info-soft text-info" },
  COMPLETION_ACCEPTED: { icon: BadgeCheck, tone: "bg-primary/10 text-primary" },
  COMPLETION_REJECTED: { icon: Undo2, tone: "bg-warning-soft text-warning" },
  RATING_RECEIVED: { icon: Star, tone: "bg-warning-soft text-warning" },
};

export default async function NotificationsPage() {
  const user = await requireUser();
  // Always the caller's own notifications (id from the verified session).
  const items = await listNotifications(user.id);
  const unread = items.filter((n) => !n.readAt).length;
  const now = new Date();

  return (
    <>
      <PageHeader
        title="Notifications"
        description={unread ? `${unread} unread` : "You are all caught up."}
        actions={unread ? <MarkAllReadButton /> : null}
      />
      <div className="overflow-hidden rounded-xl border bg-card shadow-card">
        {items.length === 0 ? (
          <EmptyState
            icon={Bell}
            title="No notifications yet"
            description={
              user.role === "ADMIN"
                ? "Bid submissions and closed tenders will appear here."
                : "Tender invitations, bid confirmations and outcomes will appear here."
            }
          />
        ) : (
          <ul className="divide-y">
            {items.map((n) => {
              const s = ICON[n.type];
              const Icon = s.icon;
              return (
                <li key={n.id}>
                  <NotificationLink id={n.id} unread={!n.readAt}>
                    <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-lg", s.tone)}>
                      <Icon className="size-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2">
                        <span className={cn("text-sm", n.readAt ? "font-medium text-foreground/90" : "font-semibold text-foreground")}>
                          {n.title}
                        </span>
                        {!n.readAt ? <span className="size-2 rounded-full bg-primary" aria-label="Unread" /> : null}
                      </span>
                      <span className="mt-0.5 block text-sm leading-relaxed text-muted-foreground">{n.body}</span>
                      <time
                        dateTime={n.createdAt.toISOString()}
                        title={formatDateTime(n.createdAt)}
                        className="mt-1 block text-xs text-muted-foreground"
                      >
                        {formatRelative(n.createdAt, now)} · {formatDateTime(n.createdAt)}
                      </time>
                    </span>
                  </NotificationLink>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </>
  );
}
