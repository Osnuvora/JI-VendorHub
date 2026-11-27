"use client";

import { Check } from "lucide-react";

import { cn } from "@/lib/utils";

export type PickerCategory = { id: string; name: string; description?: string | null };

/** Multi-select category chooser rendered as accessible checkbox cards. */
export function CategoryPicker({
  id,
  categories,
  value,
  onChange,
  invalid,
}: {
  id: string;
  categories: PickerCategory[];
  value: string[];
  onChange: (value: string[]) => void;
  invalid?: boolean;
}) {
  const toggle = (categoryId: string) =>
    onChange(value.includes(categoryId) ? value.filter((v) => v !== categoryId) : [...value, categoryId]);

  return (
    <div
      id={id}
      role="group"
      data-invalid={invalid || undefined}
      className="grid grid-cols-1 gap-2 sm:grid-cols-2"
    >
      {categories.map((category) => {
        const checked = value.includes(category.id);
        return (
          <label
            key={category.id}
            className={cn(
              "flex cursor-pointer items-start gap-3 rounded-lg border bg-card px-3.5 py-3 shadow-xs transition-colors has-focus-visible:ring-3 has-focus-visible:ring-ring/50",
              checked ? "border-primary/50 bg-accent/50" : "hover:border-foreground/20 hover:bg-muted/40",
              invalid && !checked && "border-destructive/40",
            )}
          >
            <input
              type="checkbox"
              className="sr-only"
              checked={checked}
              onChange={() => toggle(category.id)}
            />
            <span
              aria-hidden
              className={cn(
                "mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-[4px] border transition-colors",
                checked ? "border-primary bg-primary text-primary-foreground" : "border-input bg-card",
              )}
            >
              {checked ? <Check className="size-3" strokeWidth={3} /> : null}
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-medium text-foreground">{category.name}</span>
              {category.description ? (
                <span className="mt-0.5 block text-xs leading-snug text-muted-foreground">{category.description}</span>
              ) : null}
            </span>
          </label>
        );
      })}
    </div>
  );
}
