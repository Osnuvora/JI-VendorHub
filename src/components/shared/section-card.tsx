import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/** Card with a header row (title, description, action) and a body. */
export function SectionCard({
  title,
  description,
  action,
  children,
  className,
  bodyClassName,
  flush,
}: {
  title?: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
  /** Remove body padding (for tables and lists). */
  flush?: boolean;
}) {
  return (
    <section className={cn("overflow-hidden rounded-xl border bg-card shadow-card", className)}>
      {title || action ? (
        <header className="flex items-start justify-between gap-4 border-b px-5 py-4 sm:px-6">
          <div className="min-w-0">
            {title ? <h2 className="text-[0.95rem] font-semibold text-foreground">{title}</h2> : null}
            {description ? <p className="mt-0.5 text-sm text-muted-foreground">{description}</p> : null}
          </div>
          {action ? <div className="shrink-0">{action}</div> : null}
        </header>
      ) : null}
      <div className={cn(!flush && "px-5 py-5 sm:px-6", bodyClassName)}>{children}</div>
    </section>
  );
}

/** Two-column key/value list for detail pages. */
export function DetailList({ items, className }: { items: { label: string; value: ReactNode; wide?: boolean }[]; className?: string }) {
  return (
    <dl className={cn("grid grid-cols-1 gap-x-8 gap-y-5 sm:grid-cols-2", className)}>
      {items.map((item) => (
        <div key={item.label} className={cn("min-w-0", item.wide && "sm:col-span-2")}>
          <dt className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{item.label}</dt>
          <dd className="mt-1.5 text-sm break-words whitespace-pre-line text-foreground">{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}
