import { Ban, CheckCircle2, Clock, XCircle, type LucideIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { buttonVariants } from "@/components/ui/button";
import type { VendorStatusValue } from "@/lib/constants";
import { formatDate } from "@/lib/datetime";
import { cn } from "@/lib/utils";

const CONFIG: Record<VendorStatusValue, { icon: LucideIcon; tone: string; iconTone: string; title: string }> = {
  PENDING: {
    icon: Clock,
    tone: "border-warning/20 bg-warning-soft",
    iconTone: "bg-card text-warning",
    title: "Your application is under review",
  },
  APPROVED: {
    icon: CheckCircle2,
    tone: "border-success/20 bg-success-soft",
    iconTone: "bg-card text-success",
    title: "You are an approved vendor",
  },
  REJECTED: {
    icon: XCircle,
    tone: "border-destructive/15 bg-danger-soft",
    iconTone: "bg-card text-destructive",
    title: "Your application was not approved",
  },
  SUSPENDED: {
    icon: Ban,
    tone: "border-foreground/10 bg-muted",
    iconTone: "bg-card text-muted-foreground",
    title: "Your vendor account is suspended",
  },
};

export function StatusHero({
  status,
  reason,
  submittedAt,
  reviewedAt,
  openTenders,
}: {
  status: VendorStatusValue;
  reason: string | null;
  submittedAt: Date;
  reviewedAt: Date | null;
  openTenders: number;
}) {
  const c = CONFIG[status];
  const Icon = c.icon;

  let body: ReactNode;
  switch (status) {
    case "PENDING":
      body = (
        <>
          Submitted on {formatDate(submittedAt)}. The procurement office will review your details and service
          categories. This page will update as soon as a decision is made.
        </>
      );
      break;
    case "APPROVED":
      body = (
        <>
          Approved{reviewedAt ? ` on ${formatDate(reviewedAt)}` : ""}. When you are invited to a tender you can view
          its documents and submit a sealed bid before the deadline.
        </>
      );
      break;
    case "REJECTED":
    case "SUSPENDED":
      body = (
        <>
          {reason ? (
            <>
              <span className="font-medium text-foreground">Reason:</span> {reason}
              <br />
            </>
          ) : null}
          Please contact the procurement office of JI District Central if you have questions.
        </>
      );
      break;
  }

  return (
    <div className={cn("flex flex-col gap-5 rounded-xl border p-5 sm:flex-row sm:items-center sm:p-6", c.tone)}>
      <span className={cn("flex size-12 shrink-0 items-center justify-center rounded-xl shadow-card", c.iconTone)}>
        <Icon className="size-6" />
      </span>
      <div className="min-w-0 flex-1">
        <h2 className="text-lg font-semibold">{c.title}</h2>
        <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{body}</p>
      </div>
      {status === "APPROVED" ? (
        <Link href="/vendor/tenders" className={buttonVariants({ className: "shrink-0" })}>
          My tenders{openTenders ? ` (${openTenders} open)` : ""}
        </Link>
      ) : null}
    </div>
  );
}
