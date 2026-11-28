import type { LucideIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

const tones = {
  green: "bg-success-soft text-success",
  amber: "bg-warning-soft text-warning",
  blue: "bg-info-soft text-info",
  neutral: "bg-muted text-muted-foreground",
} as const;

export function StatCard({
  label,
  value,
  icon: Icon,
  tone = "neutral",
  valueLabel,
  hint,
  href,
}: {
  label: string;
  value: number | string;
  /** Small word after the value, e.g. "open". */
  valueLabel?: string;
  icon: LucideIcon;
  tone?: keyof typeof tones;
  hint?: ReactNode;
  href?: string;
}) {
  const body = (
    <>
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm font-medium text-muted-foreground">{label}</p>
        <span className={cn("flex size-9 items-center justify-center rounded-lg", tones[tone])}>
          <Icon className="size-[1.1rem]" />
        </span>
      </div>
      <p className="mt-3 text-3xl font-semibold tracking-tight text-foreground tabular">
        {value}
        {valueLabel ? " " : null}
        {valueLabel ? <span className="ml-0.5 text-sm font-medium tracking-normal text-muted-foreground">{valueLabel}</span> : null}
      </p>
      {hint ? <p className="mt-1.5 text-xs text-muted-foreground">{hint}</p> : null}
    </>
  );
  const className =
    "block rounded-xl border bg-card p-5 shadow-card transition-[box-shadow,border-color] outline-none";
  return href ? (
    <Link
      href={href}
      className={cn(className, "hover:border-primary/25 hover:shadow-raised focus-visible:ring-3 focus-visible:ring-ring/50")}
    >
      {body}
    </Link>
  ) : (
    <div className={className}>{body}</div>
  );
}
