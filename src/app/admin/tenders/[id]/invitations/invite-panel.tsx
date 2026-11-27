"use client";

import { Check, Loader2, MailPlus, Search, Users } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";

import { FormAlert } from "@/components/forms/form-field";
import { EmptyState } from "@/components/shared/empty-state";
import { CategoryChip, InvitationStatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { InvitationStatusValue } from "@/lib/constants";
import { cn } from "@/lib/utils";
import { inviteVendorsAction } from "@/server/invitations/actions";

type Vendor = {
  id: string;
  businessName: string;
  city: string;
  categories: { id: string; name: string }[];
  invitationStatus: InvitationStatusValue | null;
};

const ALL = "all";

export function InvitePanel({
  tenderId,
  vendors,
  categories,
  categoryId,
}: {
  tenderId: string;
  vendors: Vendor[];
  categories: { id: string; name: string }[];
  /** Current category filter, or "all". */
  categoryId: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [navigating, startNavigation] = useTransition();

  const canInvite = (v: Vendor) => v.invitationStatus === null || v.invitationStatus === "WITHDRAWN";
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? vendors.filter((v) => v.businessName.toLowerCase().includes(q) || v.city.toLowerCase().includes(q)) : vendors;
  }, [vendors, query]);
  const eligibleShown = shown.filter(canInvite);
  const allShownSelected = eligibleShown.length > 0 && eligibleShown.every((v) => selected.has(v.id));

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const selectAllShown = () =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (allShownSelected) eligibleShown.forEach((v) => next.delete(v.id));
      else eligibleShown.forEach((v) => next.add(v.id));
      return next;
    });

  const changeCategory = (value: string) => {
    const sp = new URLSearchParams(searchParams.toString());
    sp.set("category", value);
    setSelected(new Set());
    startNavigation(() => router.replace(`${pathname}?${sp}`, { scroll: false }));
  };

  const invite = () => {
    setError(null);
    startTransition(async () => {
      const result = await inviteVendorsAction(tenderId, { vendorIds: [...selected] });
      if (result.ok) {
        toast.success(result.message ?? "Vendors invited.");
        setSelected(new Set());
      } else {
        setError(result.fieldErrors?.vendorIds?.[0] ?? result.error);
      }
    });
  };

  return (
    <section className="overflow-hidden rounded-xl border bg-card shadow-card">
      <header className="flex flex-col gap-3 border-b px-5 py-4 sm:px-6">
        <div>
          <h2 className="text-[0.95rem] font-semibold">Invite vendors</h2>
          <p className="mt-0.5 text-sm text-muted-foreground">Only approved, active vendors are listed. Nobody is invited automatically.</p>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Select value={categoryId} onValueChange={changeCategory}>
            <SelectTrigger className="w-full sm:w-56" aria-label="Filter by service category">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>All categories</SelectItem>
              {categories.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search vendor or city…"
              aria-label="Search vendors"
              className="pl-9"
              maxLength={100}
            />
          </div>
        </div>
      </header>

      {shown.length === 0 ? (
        <EmptyState
          icon={Users}
          title="No approved vendors match"
          description={categoryId === ALL ? "Approve vendors first, then invite them here." : "Try another category or show all categories."}
          className="py-10"
        />
      ) : (
        <>
          <div className="flex items-center justify-between gap-3 border-b bg-muted/30 px-5 py-2.5 text-sm sm:px-6">
            <button
              type="button"
              onClick={selectAllShown}
              disabled={eligibleShown.length === 0}
              className="font-medium text-primary hover:underline disabled:text-muted-foreground disabled:no-underline"
            >
              {allShownSelected ? "Clear selection" : `Select all ${eligibleShown.length} shown`}
            </button>
            <span className="text-muted-foreground tabular">{selected.size} selected</span>
          </div>
          <ul className={cn("max-h-[28rem] divide-y overflow-y-auto", navigating && "opacity-60")}>
            {shown.map((v) => {
              const eligible = canInvite(v);
              const checked = selected.has(v.id);
              return (
                <li key={v.id}>
                  <label
                    className={cn(
                      "relative flex items-center gap-3.5 px-5 py-3 sm:px-6",
                      eligible ? "cursor-pointer hover:bg-muted/40" : "cursor-default",
                      checked && "bg-accent/40",
                    )}
                  >
                    <input
                      type="checkbox"
                      className="peer sr-only"
                      checked={checked}
                      disabled={!eligible}
                      onChange={() => toggle(v.id)}
                      aria-label={`Select ${v.businessName}`}
                    />
                    <span
                      aria-hidden
                      className={cn(
                        "flex size-[1.1rem] shrink-0 items-center justify-center rounded-[5px] border peer-focus-visible:ring-3 peer-focus-visible:ring-ring/50",
                        checked ? "border-primary bg-primary text-primary-foreground" : "border-input bg-background",
                        !eligible && "opacity-40",
                      )}
                    >
                      {checked ? <Check className="size-3" strokeWidth={3} /> : null}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{v.businessName}</span>
                      <span className="mt-1 flex flex-wrap items-center gap-1.5">
                        {v.categories.slice(0, 3).map((c) => (
                          <CategoryChip key={c.id} name={c.name} className="h-5 text-[0.7rem]" />
                        ))}
                        <span className="text-xs text-muted-foreground">· {v.city}</span>
                      </span>
                    </span>
                    {v.invitationStatus && v.invitationStatus !== "WITHDRAWN" ? (
                      <InvitationStatusBadge status={v.invitationStatus} />
                    ) : v.invitationStatus === "WITHDRAWN" ? (
                      <span className="text-xs text-muted-foreground">Previously removed</span>
                    ) : null}
                  </label>
                </li>
              );
            })}
          </ul>
        </>
      )}

      <footer className="flex flex-col gap-3 border-t px-5 py-4 sm:px-6">
        {error ? <FormAlert>{error}</FormAlert> : null}
        <Button onClick={invite} disabled={pending || selected.size === 0} className="w-full sm:w-auto sm:self-end">
          {pending ? <Loader2 className="animate-spin" /> : <MailPlus />}
          Invite {selected.size || ""} selected vendor{selected.size === 1 ? "" : "s"}
        </Button>
      </footer>
    </section>
  );
}
