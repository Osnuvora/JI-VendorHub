"use client";

import { Loader2, Star } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { FormAlert } from "@/components/forms/form-field";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { SCORE_SCALE } from "@/lib/bidding";
import { cn } from "@/lib/utils";
import { RATING_CRITERIA, type RatingCriterionKey } from "@/lib/work-orders";
import { rateVendorAction } from "@/server/work-orders/actions";

/** One-time rating of a completed work order (cannot be edited afterwards). */
export function RatingForm({ workOrderId }: { workOrderId: string }) {
  const [scores, setScores] = useState<Record<RatingCriterionKey, number | null>>({
    qualityScore: null,
    timelinessScore: null,
    communicationScore: null,
  });
  const [comment, setComment] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const complete = Object.values(scores).every((v) => v !== null);

  const save = () => {
    setError(null);
    startTransition(async () => {
      const result = await rateVendorAction(workOrderId, {
        qualityScore: scores.qualityScore!,
        timelinessScore: scores.timelinessScore!,
        communicationScore: scores.communicationScore!,
        comment: comment.trim(),
      });
      if (result.ok) toast.success(result.message ?? "Rating saved.");
      else setError(result.error);
    });
  };

  return (
    <div className="flex flex-col gap-5">
      <p className="text-xs leading-relaxed text-muted-foreground">
        Rate from 1 (poor) to 5 (excellent). A rating can be given once and cannot be changed.
      </p>
      {RATING_CRITERIA.map((c) => (
        <fieldset key={c.key} disabled={pending}>
          <legend className="text-sm font-medium">
            {c.label} <span className="text-destructive">*</span>
          </legend>
          <div className="mt-2 grid grid-cols-5 gap-1.5" role="radiogroup" aria-label={c.label}>
            {SCORE_SCALE.map((s) => {
              const selected = scores[c.key] === s.value;
              return (
                <button
                  key={s.value}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  aria-label={`${c.label}: ${s.value} — ${s.label}`}
                  title={s.label}
                  onClick={() => setScores((prev) => ({ ...prev, [c.key]: s.value }))}
                  className={cn(
                    "flex h-10 items-center justify-center rounded-lg border text-sm font-semibold transition-colors disabled:cursor-not-allowed",
                    selected ? "border-primary bg-primary text-primary-foreground" : "bg-background hover:border-primary/40 hover:bg-accent/40",
                  )}
                >
                  {s.value}
                </button>
              );
            })}
          </div>
        </fieldset>
      ))}
      <div className="flex flex-col gap-1.5">
        <label htmlFor="rating-comment" className="text-sm font-medium">
          Comment <span className="font-normal text-muted-foreground">(optional, private)</span>
        </label>
        <Textarea id="rating-comment" value={comment} onChange={(e) => setComment(e.target.value)} rows={3} maxLength={1000} disabled={pending} />
      </div>
      {error ? <FormAlert>{error}</FormAlert> : null}
      <Button onClick={save} disabled={!complete || pending}>
        {pending ? <Loader2 className="animate-spin" /> : <Star />} Save rating
      </Button>
    </div>
  );
}
