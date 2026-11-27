"use client";

import { Loader2, Search, X } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";

import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export type StatusTab = { value: string | undefined; label: string; count: number };

/** Search box (debounced into ?q=) plus status filter tabs (?status=). */
export function ListToolbar({
  tabs,
  placeholder,
}: {
  tabs: StatusTab[];
  placeholder: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const currentStatus = searchParams.get("status") ?? undefined;
  const [query, setQuery] = useState(searchParams.get("q") ?? "");
  const [pending, startTransition] = useTransition();
  const first = useRef(true);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const handle = setTimeout(() => {
      const sp = new URLSearchParams(searchParams.toString());
      if (query.trim()) sp.set("q", query.trim());
      else sp.delete("q");
      sp.delete("page");
      startTransition(() => router.replace(sp.size ? `${pathname}?${sp}` : pathname, { scroll: false }));
    }, 300);
    return () => clearTimeout(handle);
    // searchParams intentionally omitted: only typing should trigger a search.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  const tabHref = (value: string | undefined) => {
    const sp = new URLSearchParams(searchParams.toString());
    if (value) sp.set("status", value);
    else sp.delete("status");
    sp.delete("page");
    return sp.size ? `${pathname}?${sp}` : pathname;
  };

  return (
    <div className="flex flex-col gap-3 border-b px-5 py-3.5 sm:px-6 lg:flex-row lg:items-center lg:justify-between">
      <div role="tablist" aria-label="Filter by status" className="-mx-1 flex gap-1 overflow-x-auto px-1">
        {tabs.map((tab) => {
          const active = tab.value === currentStatus;
          return (
            <Link
              key={tab.label}
              href={tabHref(tab.value)}
              role="tab"
              aria-selected={active}
              scroll={false}
              className={cn(
                "inline-flex h-8 items-center gap-2 rounded-lg px-3 text-sm font-medium whitespace-nowrap transition-colors",
                active ? "bg-accent text-accent-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              {tab.label}
              <span
                className={cn(
                  "rounded-full px-1.5 text-[0.7rem] font-semibold tabular",
                  active ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground",
                )}
              >
                {tab.count}
              </span>
            </Link>
          );
        })}
      </div>
      <div className="relative w-full lg:w-72">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={placeholder}
          aria-label={placeholder}
          className="pr-9 pl-9 [&::-webkit-search-cancel-button]:hidden"
          maxLength={100}
        />
        {pending ? (
          <Loader2 className="absolute top-1/2 right-3 size-4 -translate-y-1/2 animate-spin text-muted-foreground" />
        ) : query ? (
          <button
            type="button"
            onClick={() => setQuery("")}
            className="absolute top-1/2 right-2 flex size-6 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
            aria-label="Clear search"
          >
            <X className="size-3.5" />
          </button>
        ) : null}
      </div>
    </div>
  );
}
