import {
  Archive,
  ArchiveRestore,
  Trash2,
  Award,
  Ban,
  BadgeCheck,
  ClipboardList,
  Hammer,
  Star,
  Undo2,
  ClipboardCheck,
  Gavel,
  Lock,
  MailPlus,
  MailX,
  CheckCircle2,
  FilePlus2,
  FileText,
  FileX2,
  KeyRound,
  Paperclip,
  PencilLine,
  RotateCcw,
  Send,
  Tag,
  UserPlus,
  XCircle,
  type LucideIcon,
} from "lucide-react";

import type { AuditAction } from "@/generated/prisma/enums";
import { formatDateTime, formatRelative } from "@/lib/datetime";
import { cn } from "@/lib/utils";

const ACTION_STYLE: Record<AuditAction, { icon: LucideIcon; tone: string }> = {
  VENDOR_REGISTERED: { icon: UserPlus, tone: "bg-info-soft text-info" },
  VENDOR_APPROVED: { icon: CheckCircle2, tone: "bg-success-soft text-success" },
  VENDOR_REJECTED: { icon: XCircle, tone: "bg-danger-soft text-destructive" },
  VENDOR_SUSPENDED: { icon: Ban, tone: "bg-warning-soft text-warning" },
  VENDOR_REACTIVATED: { icon: RotateCcw, tone: "bg-success-soft text-success" },
  VENDOR_UPDATED: { icon: PencilLine, tone: "bg-muted text-muted-foreground" },
  VENDOR_PROFILE_SELF_UPDATED: { icon: PencilLine, tone: "bg-muted text-muted-foreground" },
  TENDER_CREATED: { icon: FilePlus2, tone: "bg-info-soft text-info" },
  TENDER_UPDATED: { icon: FileText, tone: "bg-muted text-muted-foreground" },
  TENDER_PUBLISHED: { icon: Send, tone: "bg-success-soft text-success" },
  TENDER_CANCELLED: { icon: FileX2, tone: "bg-danger-soft text-destructive" },
  TENDER_DOCUMENT_UPLOADED: { icon: Paperclip, tone: "bg-muted text-muted-foreground" },
  TENDER_DOCUMENT_DELETED: { icon: Paperclip, tone: "bg-muted text-muted-foreground" },
  CATEGORY_CREATED: { icon: Tag, tone: "bg-muted text-muted-foreground" },
  CATEGORY_UPDATED: { icon: Tag, tone: "bg-muted text-muted-foreground" },
  CATEGORY_DELETED: { icon: Tag, tone: "bg-muted text-muted-foreground" },
  ADMIN_CREATED: { icon: KeyRound, tone: "bg-muted text-muted-foreground" },
  PASSWORD_CHANGED: { icon: KeyRound, tone: "bg-muted text-muted-foreground" },
  VENDOR_INVITED: { icon: MailPlus, tone: "bg-info-soft text-info" },
  INVITATION_WITHDRAWN: { icon: MailX, tone: "bg-muted text-muted-foreground" },
  BID_SUBMITTED: { icon: Gavel, tone: "bg-success-soft text-success" },
  BID_REVISED: { icon: Gavel, tone: "bg-info-soft text-info" },
  TENDER_CLOSED: { icon: Lock, tone: "bg-warning-soft text-warning" },
  BID_EVALUATED: { icon: ClipboardCheck, tone: "bg-muted text-muted-foreground" },
  TENDER_AWARDED: { icon: Award, tone: "bg-primary/10 text-primary" },
  WORK_ORDER_CREATED: { icon: ClipboardList, tone: "bg-info-soft text-info" },
  WORK_ORDER_ACCEPTED: { icon: CheckCircle2, tone: "bg-success-soft text-success" },
  WORK_ORDER_DECLINED: { icon: XCircle, tone: "bg-danger-soft text-destructive" },
  WORK_PROGRESS_UPDATED: { icon: Hammer, tone: "bg-warning-soft text-warning" },
  WORK_COMPLETION_SUBMITTED: { icon: Send, tone: "bg-info-soft text-info" },
  WORK_COMPLETION_VERIFIED: { icon: BadgeCheck, tone: "bg-primary/10 text-primary" },
  WORK_COMPLETION_REJECTED: { icon: Undo2, tone: "bg-warning-soft text-warning" },
  VENDOR_RATED: { icon: Star, tone: "bg-warning-soft text-warning" },
  WORK_ORDER_CANCELLED: { icon: Ban, tone: "bg-danger-soft text-destructive" },
  TENDER_ARCHIVED: { icon: Archive, tone: "bg-muted text-muted-foreground" },
  TENDER_RESTORED: { icon: ArchiveRestore, tone: "bg-info-soft text-info" },
  TENDER_DELETED: { icon: Trash2, tone: "bg-danger-soft text-destructive" },
};

export type ActivityItem = {
  id: string;
  action: AuditAction;
  summary: string;
  createdAt: Date;
  actor: { name: string } | null;
};

export function ActivityList({ items, compact }: { items: ActivityItem[]; compact?: boolean }) {
  const now = new Date();
  return (
    <ol className="relative">
      {items.map((item, i) => {
        const style = ACTION_STYLE[item.action];
        const Icon = style.icon;
        return (
          <li key={item.id} className={cn("relative flex gap-3.5", compact ? "pb-4" : "pb-5", i === items.length - 1 && "pb-0")}>
            {i < items.length - 1 ? (
              <span aria-hidden className="absolute top-8 bottom-0 left-[0.9rem] w-px bg-border" />
            ) : null}
            <span className={cn("relative flex size-7 shrink-0 items-center justify-center rounded-full ring-4 ring-card", style.tone)}>
              <Icon className="size-3.5" />
            </span>
            <div className="min-w-0 pt-0.5">
              <p className="text-sm leading-snug text-foreground">{item.summary}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {item.actor?.name ?? "System"} ·{" "}
                <time dateTime={item.createdAt.toISOString()} title={formatDateTime(item.createdAt)}>
                  {formatRelative(item.createdAt, now)}
                </time>
              </p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
