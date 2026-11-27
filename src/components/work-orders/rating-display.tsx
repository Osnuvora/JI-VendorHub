import { Star } from "lucide-react";

import { cn } from "@/lib/utils";

/** Five-star display of a 1–5 score (decimal averages are rounded for the stars). */
export function Stars({ value, className }: { value: number; className?: string }) {
  const filled = Math.round(value);
  return (
    <span className={cn("inline-flex items-center gap-0.5", className)} aria-label={`${value} out of 5`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Star key={i} className={cn("size-3.5", i <= filled ? "fill-warning text-warning" : "text-muted-foreground/40")} aria-hidden />
      ))}
    </span>
  );
}

export function ScoreRow({ label, value }: { label: string; value: number | string }) {
  const n = typeof value === "string" ? Number(value) : value;
  return (
    <div className="flex items-center justify-between gap-3 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span className="flex items-center gap-2">
        <Stars value={n} />
        <span className="w-7 text-right font-medium tabular">{typeof value === "string" ? value : value.toFixed(0)}</span>
      </span>
    </div>
  );
}
