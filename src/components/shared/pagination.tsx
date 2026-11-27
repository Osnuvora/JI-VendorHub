import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Server-rendered pagination that preserves existing query parameters. */
export function Pagination({
  page,
  pageCount,
  total,
  pathname,
  params,
}: {
  page: number;
  pageCount: number;
  total: number;
  pathname: string;
  params: Record<string, string | undefined>;
}) {
  if (pageCount <= 1) {
    return <p className="px-5 py-3.5 text-xs text-muted-foreground sm:px-6">{total} {total === 1 ? "record" : "records"}</p>;
  }
  const href = (p: number) => {
    const sp = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v) sp.set(k, v);
    if (p > 1) sp.set("page", String(p));
    const qs = sp.toString();
    return qs ? `${pathname}?${qs}` : pathname;
  };
  const linkClass = buttonVariants({ variant: "outline", size: "sm" });
  return (
    <nav aria-label="Pagination" className="flex items-center justify-between gap-3 border-t px-5 py-3 sm:px-6">
      <p className="text-xs text-muted-foreground tabular">
        Page {page} of {pageCount} · {total} records
      </p>
      <div className="flex gap-2">
        {page > 1 ? (
          <Link href={href(page - 1)} className={linkClass}>
            <ChevronLeft /> Previous
          </Link>
        ) : (
          <span className={cn(linkClass, "pointer-events-none opacity-50")}>
            <ChevronLeft /> Previous
          </span>
        )}
        {page < pageCount ? (
          <Link href={href(page + 1)} className={linkClass}>
            Next <ChevronRight />
          </Link>
        ) : (
          <span className={cn(linkClass, "pointer-events-none opacity-50")}>
            Next <ChevronRight />
          </span>
        )}
      </div>
    </nav>
  );
}
