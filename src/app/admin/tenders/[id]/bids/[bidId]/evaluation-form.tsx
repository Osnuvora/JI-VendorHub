"use client";

import { Loader2 } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { FormAlert } from "@/components/forms/form-field";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { averageScore, EVALUATION_CRITERIA, SCORE_SCALE, type EvaluationCriterionKey } from "@/lib/bidding";
import { cn } from "@/lib/utils";
import { saveBidEvaluationAction } from "@/server/bids/admin-actions";

type Scores = Record<EvaluationCriterionKey, number | null>;

export function EvaluationForm({
  bidId,
  initial,
  readOnly,
}: {
  bidId: string;
  initial: (Scores & { notes: string }) | null;
  readOnly: boolean;
}) {
  const [scores, setScores] = useState<Scores>({
    priceScore: initial?.priceScore ?? null,
    qualityScore: initial?.qualityScore ?? null,
    deliveryScore: initial?.deliveryScore ?? null,
    performanceScore: initial?.performanceScore ?? null,
  });
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const complete = scores.priceScore !== null && scores.qualityScore !== null && scores.deliveryScore !== null;
  const average = averageScore(Object.values(scores));

  const save = () => {
    if (!complete) return;
    setError(null);
    startTransition(async () => {
      const result = await saveBidEvaluationAction(bidId, {
        priceScore: scores.priceScore!,
        qualityScore: scores.qualityScore!,
        deliveryScore: scores.deliveryScore!,
        performanceScore: scores.performanceScore,
        notes: notes.trim(),
      });
      if (result.ok) toast.success(result.message ?? "Saved.");
      else setError(result.error);
    });
  };

  return (
    <div className="flex flex-col gap-5">
      <p className="text-xs leading-relaxed text-muted-foreground">
        Score each criterion from 1 (poor) to 5 (excellent). Evaluations are private to administrators and never shown to vendors.
      </p>
      {EVALUATION_CRITERIA.map((c) => (
        <fieldset key={c.key} disabled={readOnly || pending}>
          <legend className="text-sm font-medium">
            {c.label}
            {c.required ? <span className="text-destructive"> *</span> : <span className="font-normal text-muted-foreground"> (optional)</span>}
          </legend>
          <p className="text-xs text-muted-foreground">{c.hint}</p>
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
                  onClick={() =>
                    setScores((prev) => ({ ...prev, [c.key]: !c.required && prev[c.key] === s.value ? null : s.value }))
                  }
                  className={cn(
                    "flex h-10 flex-col items-center justify-center rounded-lg border text-sm font-semibold transition-colors disabled:cursor-not-allowed",
                    selected
                      ? "border-primary bg-primary text-primary-foreground"
                      : "bg-background text-foreground hover:border-primary/40 hover:bg-accent/40",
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
        <label htmlFor="evaluation-notes" className="text-sm font-medium">
          Notes <span className="font-normal text-muted-foreground">(optional)</span>
        </label>
        <Textarea
          id="evaluation-notes"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={3}
          maxLength={2000}
          disabled={readOnly || pending}
          placeholder="Observations on material samples, delivery plan, past work…"
        />
      </div>

      <div className="flex items-center justify-between gap-3 rounded-lg border bg-muted/30 px-4 py-3">
        <span className="text-sm text-muted-foreground">Average score</span>
        <span className="text-lg font-semibold tabular">{average ?? "—"}<span className="text-sm font-normal text-muted-foreground"> / 5</span></span>
      </div>

      {error ? <FormAlert>{error}</FormAlert> : null}
      {!readOnly ? (
        <Button onClick={save} disabled={!complete || pending}>
          {pending ? <Loader2 className="animate-spin" /> : null}
          Save evaluation
        </Button>
      ) : null}
    </div>
  );
}
