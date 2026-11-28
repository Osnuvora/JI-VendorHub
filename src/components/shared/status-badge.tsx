import type { VendorBidState } from "@/lib/bidding";
import type { InvitationStatusValue, TenderStatusValue, VendorStatusValue, WorkOrderStatusValue } from "@/lib/constants";
import { cn } from "@/lib/utils";

const base =
  "inline-flex h-6 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium whitespace-nowrap ring-1 ring-inset";

type Style = { label: string; className: string; dot: string };

const TONE = {
  neutral: { className: "bg-muted text-muted-foreground ring-foreground/10", dot: "bg-muted-foreground" },
  success: { className: "bg-success-soft text-success ring-success/15", dot: "bg-success" },
  warning: { className: "bg-warning-soft text-warning ring-warning/15", dot: "bg-warning" },
  danger: { className: "bg-danger-soft text-destructive ring-destructive/15", dot: "bg-destructive" },
  info: { className: "bg-info-soft text-info ring-info/15", dot: "bg-info" },
  primary: { className: "bg-primary/10 text-primary ring-primary/20", dot: "bg-primary" },
} as const;

const style = (label: string, tone: keyof typeof TONE): Style => ({ label, ...TONE[tone] });

const VENDOR: Record<VendorStatusValue, Style> = {
  PENDING: style("Pending review", "warning"),
  APPROVED: style("Approved", "success"),
  REJECTED: style("Rejected", "danger"),
  SUSPENDED: style("Suspended", "neutral"),
};

const TENDER: Record<TenderStatusValue, Style> = {
  DRAFT: style("Draft", "neutral"),
  PUBLISHED: style("Open for bids", "success"),
  CLOSED: style("Bidding closed", "warning"),
  AWARDED: style("Awarded", "primary"),
  CANCELLED: style("Cancelled", "danger"),
};

const INVITATION: Record<InvitationStatusValue, Style> = {
  INVITED: style("Invited", "info"),
  VIEWED: style("Viewed", "warning"),
  BID_SUBMITTED: style("Bid submitted", "success"),
  WITHDRAWN: style("Withdrawn", "neutral"),
};

const BID_STATE: Record<VendorBidState, Style> = {
  BID_NOT_SUBMITTED: style("Bid not submitted", "warning"),
  BID_SUBMITTED: style("Bid submitted", "success"),
  BID_UPDATED: style("Bid updated", "success"),
  DEADLINE_PASSED: style("Deadline passed", "neutral"),
  TENDER_CANCELLED: style("Tender cancelled", "danger"),
  AWARDED: style("Awarded", "primary"),
  NOT_SELECTED: style("Not selected", "neutral"),
};

const WORK_ORDER: Record<WorkOrderStatusValue, Style> = {
  ISSUED: style("Awaiting acceptance", "info"),
  ACCEPTED: style("Accepted", "success"),
  DECLINED: style("Declined", "danger"),
  IN_PROGRESS: style("In progress", "warning"),
  COMPLETION_SUBMITTED: style("Completion submitted", "info"),
  COMPLETED: style("Completed", "primary"),
  CANCELLED: style("Cancelled", "neutral"),
};

const labels = <K extends string>(map: Record<K, Style>) =>
  Object.fromEntries(Object.entries<Style>(map).map(([k, v]) => [k, v.label])) as Record<K, string>;

export const VENDOR_STATUS_LABEL = labels(VENDOR);
export const TENDER_STATUS_LABEL = labels(TENDER);
export const INVITATION_STATUS_LABEL = labels(INVITATION);
export const BID_STATE_LABEL = labels(BID_STATE);
export const WORK_ORDER_STATUS_LABEL = labels(WORK_ORDER);

function Badge({ s, className }: { s: Style; className?: string }) {
  return (
    <span className={cn(base, s.className, className)}>
      <span className={cn("size-1.5 rounded-full", s.dot)} aria-hidden />
      {s.label}
    </span>
  );
}

export function VendorStatusBadge({ status, className }: { status: VendorStatusValue; className?: string }) {
  return <Badge s={VENDOR[status]} className={className} />;
}

export function TenderStatusBadge({ status, className }: { status: TenderStatusValue; className?: string }) {
  return <Badge s={TENDER[status]} className={className} />;
}

export function InvitationStatusBadge({ status, className }: { status: InvitationStatusValue; className?: string }) {
  return <Badge s={INVITATION[status]} className={className} />;
}

export function BidStateBadge({ state, className }: { state: VendorBidState; className?: string }) {
  return <Badge s={BID_STATE[state]} className={className} />;
}

export function WorkOrderStatusBadge({ status, className }: { status: WorkOrderStatusValue; className?: string }) {
  return <Badge s={WORK_ORDER[status]} className={className} />;
}

/** Marks a tender published in the last few days. */
export function NewBadge({ className }: { className?: string }) {
  return <Badge s={style("New", "info")} className={cn("h-5 px-2 text-[0.7rem]", className)} />;
}

export function CategoryChip({ name, className }: { name: string; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex h-6 items-center rounded-md bg-secondary px-2 text-xs font-medium text-secondary-foreground",
        className,
      )}
    >
      {name}
    </span>
  );
}
