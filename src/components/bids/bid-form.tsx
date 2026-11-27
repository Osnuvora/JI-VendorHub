"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Gavel, Loader2, ShieldCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useForm, useWatch } from "react-hook-form";

import { applyServerErrors, fieldAria, FormAlert, FormField } from "@/components/forms/form-field";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { pluralDays } from "@/lib/bidding";
import { formatPKR, isValidMoney, normalizeMoneyInput } from "@/lib/money";
import { bidFormSchema, type BidFormInput, type BidFormValues } from "@/lib/validations/bid";
import { submitBidAction } from "@/server/bids/vendor-actions";

export function BidForm({
  tenderId,
  defaults,
  revision,
  quantityLabel,
  cancelHref,
}: {
  tenderId: string;
  defaults: BidFormInput;
  /** Version number of the current bid when revising. */
  revision: number | null;
  quantityLabel: string;
  cancelHref: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [formError, setFormError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<BidFormValues | null>(null);

  const form = useForm<BidFormInput, unknown, BidFormValues>({
    resolver: zodResolver(bidFormSchema),
    mode: "onTouched",
    defaultValues: defaults,
  });
  const {
    register,
    formState: { errors },
  } = form;
  const err = (name: keyof BidFormInput) => errors[name]?.message;
  const priceInput = useWatch({ control: form.control, name: "totalPrice" }) ?? "";
  const normalized = normalizeMoneyInput(priceInput);

  const onSubmit = form.handleSubmit((values) => {
    setFormError(null);
    setConfirming(values);
  });

  const confirm = () => {
    if (!confirming) return;
    startTransition(async () => {
      const result = await submitBidAction(tenderId, confirming);
      if (!result.ok) {
        setConfirming(null);
        setFormError(result.error);
        applyServerErrors(form, result);
        return;
      }
      router.push(`/vendor/tenders/${tenderId}?bid=${revision ? "updated" : "submitted"}`);
    });
  };

  return (
    <form method="post" onSubmit={onSubmit} className="flex flex-col gap-6" noValidate>
      {formError ? <FormAlert title="Your bid was not submitted">{formError}</FormAlert> : null}

      <section className="rounded-xl border bg-card shadow-card">
        <header className="border-b px-5 py-4 sm:px-6">
          <h2 className="text-[0.95rem] font-semibold">Price</h2>
          <p className="mt-0.5 text-sm text-muted-foreground">Quote the total price for {quantityLabel}, in Pakistani Rupees.</p>
        </header>
        <div className="grid grid-cols-1 gap-5 px-5 py-5 sm:grid-cols-2 sm:px-6">
          <FormField
            id="totalPrice"
            label="Total quoted price (PKR)"
            required
            error={err("totalPrice")}
            hint={isValidMoney(normalized) ? `= ${formatPKR(normalized)}` : "Up to 2 decimal places, e.g. 125000 or 125000.50"}
            className="sm:col-span-2"
          >
            <div className="relative">
              <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm font-medium text-muted-foreground">
                Rs
              </span>
              <Input
                {...fieldAria("totalPrice", err("totalPrice"), true)}
                {...register("totalPrice")}
                inputMode="decimal"
                autoComplete="off"
                maxLength={16}
                className="h-11 pl-10 text-lg font-semibold tabular"
                placeholder="0.00"
              />
            </div>
          </FormField>
          <FormField id="deliveryDays" label="Delivery duration (days)" required error={err("deliveryDays")} hint="Days from work order to delivery">
            <Input {...fieldAria("deliveryDays", err("deliveryDays"), true)} {...register("deliveryDays")} inputMode="numeric" maxLength={3} />
          </FormField>
          <FormField id="priceValidityDays" label="Price validity (days)" required error={err("priceValidityDays")} hint="How long your quoted price remains valid">
            <Input {...fieldAria("priceValidityDays", err("priceValidityDays"), true)} {...register("priceValidityDays")} inputMode="numeric" maxLength={3} />
          </FormField>
        </div>
      </section>

      <section className="rounded-xl border bg-card shadow-card">
        <header className="border-b px-5 py-4 sm:px-6">
          <h2 className="text-[0.95rem] font-semibold">Material and quality</h2>
          <p className="mt-0.5 text-sm text-muted-foreground">Describe what you will supply against the tender specifications.</p>
        </header>
        <div className="grid grid-cols-1 gap-5 px-5 py-5 sm:px-6">
          <FormField id="materialDescription" label="Material / quality description" required error={err("materialDescription")}>
            <Textarea
              {...fieldAria("materialDescription", err("materialDescription"))}
              {...register("materialDescription")}
              rows={5}
              maxLength={3000}
              placeholder="e.g. 13 oz frontlit flex, UV-resistant eco-solvent inks, steel frame with powder coating…"
            />
          </FormField>
          <FormField id="brandSpecification" label="Brand or material specification" optional error={err("brandSpecification")}>
            <Input {...fieldAria("brandSpecification", err("brandSpecification"))} {...register("brandSpecification")} maxLength={200} />
          </FormField>
          <FormField id="notes" label="Additional notes" optional error={err("notes")}>
            <Textarea {...fieldAria("notes", err("notes"))} {...register("notes")} rows={3} maxLength={2000} />
          </FormField>
        </div>
      </section>

      <div className="flex items-start gap-3 rounded-xl border border-primary/15 bg-accent/40 px-5 py-4 text-sm">
        <ShieldCheck className="mt-0.5 size-4 shrink-0 text-primary" />
        <p className="text-foreground/80">
          <span className="font-medium text-foreground">Your bid is confidential.</span> It cannot be viewed by other
          vendors, and it is opened by the procurement office only after the deadline. You can revise it until the
          deadline; every submission is kept as a separate version and only the latest one is evaluated.
        </p>
      </div>

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="outline" onClick={() => router.push(cancelHref)} disabled={pending}>
          Cancel
        </Button>
        <Button type="submit" size="lg" disabled={pending}>
          <Gavel /> {revision ? "Review revised bid" : "Review bid"}
        </Button>
      </div>

      <Dialog open={confirming !== null} onOpenChange={(open) => !pending && !open && setConfirming(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{revision ? `Submit revised bid (version ${revision + 1})?` : "Submit your sealed bid?"}</DialogTitle>
            <DialogDescription>
              {revision
                ? "Your previous versions are kept on record. This version will become your current bid."
                : "You can revise your bid until the deadline."}
            </DialogDescription>
          </DialogHeader>
          {confirming ? (
            <dl className="grid grid-cols-2 gap-4 rounded-lg border bg-muted/30 p-4 text-sm">
              <div className="col-span-2">
                <dt className="text-xs text-muted-foreground">Total quoted price</dt>
                <dd className="text-xl font-semibold tabular">{formatPKR(confirming.totalPrice)}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Delivery</dt>
                <dd className="font-medium">{pluralDays(Number(confirming.deliveryDays))}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Price validity</dt>
                <dd className="font-medium">{pluralDays(Number(confirming.priceValidityDays))}</dd>
              </div>
            </dl>
          ) : null}
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline" disabled={pending}>
                Back
              </Button>
            </DialogClose>
            <Button onClick={confirm} disabled={pending}>
              {pending ? <Loader2 className="animate-spin" /> : null}
              {revision ? "Submit revision" : "Submit bid"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </form>
  );
}
