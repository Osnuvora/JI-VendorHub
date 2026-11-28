"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { AlertTriangle, Info, Loader2, Save, Send } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition, type ReactNode } from "react";
import { Controller, useForm } from "react-hook-form";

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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { CONFIRM_CRITICAL_KEY } from "@/lib/tender-lifecycle";
import { tenderFormSchema, type TenderFormInput, type TenderSubmitIntent } from "@/lib/validations/tender";
import { createTenderAction, updateTenderAction } from "@/server/tenders/actions";

const UNITS = ["pcs", "sq ft", "sq m", "rft", "sets", "sheets", "boxes", "reams", "lot", "days"];

function Section({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <section className="rounded-xl border bg-card shadow-card">
      <header className="border-b px-5 py-4 sm:px-6">
        <h2 className="text-[0.95rem] font-semibold">{title}</h2>
        {description ? <p className="mt-0.5 text-sm text-muted-foreground">{description}</p> : null}
      </header>
      <div className="grid grid-cols-1 gap-5 px-5 py-5 sm:grid-cols-2 sm:px-6">{children}</div>
    </section>
  );
}

export function TenderForm({
  tenderId,
  defaults,
  categories,
  cancelHref,
  stage = "draft",
  bidCount = 0,
}: {
  tenderId?: string;
  defaults: TenderFormInput;
  categories: { id: string; name: string }[];
  cancelHref: string;
  /** "published": open tender — reference and publication date are locked, no publish button. */
  stage?: "draft" | "published";
  /** Sealed bids already received (published tenders only). */
  bidCount?: number;
}) {
  const published = stage === "published";
  // Set when the server asks the admin to confirm changing key terms of a tender with bids.
  const [confirmCritical, setConfirmCritical] = useState<{ fields: string[]; message: string; values: TenderFormInput } | null>(null);
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [intent, setIntent] = useState<TenderSubmitIntent>("save");
  const [formError, setFormError] = useState<string | null>(null);

  const form = useForm<TenderFormInput>({
    resolver: zodResolver(tenderFormSchema),
    mode: "onTouched",
    defaultValues: defaults,
  });
  const { register, formState: { errors } } = form;
  const err = (name: keyof TenderFormInput) => errors[name]?.message;

  const save = (mode: TenderSubmitIntent, values: TenderFormInput, confirmCriticalChange = false) => {
    setIntent(mode);
    setFormError(null);
    startTransition(async () => {
      const result = tenderId
        ? await updateTenderAction(tenderId, values, mode, { confirmCriticalChange })
        : await createTenderAction(values, mode);
      // On success the action redirects; only failures return here.
      if (result.ok) return;
      const critical = result.fieldErrors?.[CONFIRM_CRITICAL_KEY];
      if (critical?.length && !confirmCriticalChange) {
        setConfirmCritical({ fields: critical, message: result.error, values });
        return;
      }
      setConfirmCritical(null);
      setFormError(result.error);
      applyServerErrors(form, result);
    });
  };

  const submit = (mode: TenderSubmitIntent) => form.handleSubmit((values) => save(mode, values));

  return (
    <form method="post" onSubmit={submit("save")} className="flex flex-col gap-6" noValidate>
      {formError ? <FormAlert title="The tender could not be saved">{formError}</FormAlert> : null}
      {published && bidCount > 0 ? (
        <div className="flex items-start gap-2.5 rounded-lg border border-warning/30 bg-warning-soft px-4 py-3 text-sm">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" />
          <p>
            {bidCount} sealed {bidCount === 1 ? "bid has" : "bids have"} been received. Bids stay sealed and unchanged.
            Changing the category, specifications, quantity, unit or deadline needs confirmation, and bidders will be
            notified so they can revise their bids.
          </p>
        </div>
      ) : null}

      <Section title="Overview" description="What is being procured.">
        <FormField id="title" label="Tender title" required error={err("title")} className="sm:col-span-2">
          <Input {...fieldAria("title", err("title"))} {...register("title")} placeholder="e.g. Panaflex hoardings for Ijtema-e-Aam 2026" maxLength={160} />
        </FormField>
        <FormField id="referenceNumber" label="Reference number" required hint={published ? "Locked after publication." : "Must be unique."} error={err("referenceNumber")}>
          <Input {...fieldAria("referenceNumber", err("referenceNumber"), true)} {...register("referenceNumber")} readOnly={published} className="font-mono uppercase read-only:bg-muted read-only:text-muted-foreground" maxLength={40} />
        </FormField>
        <FormField id="categoryId" label="Service category" required error={err("categoryId")}>
          <Controller
            control={form.control}
            name="categoryId"
            render={({ field }) => (
              <Select value={field.value} onValueChange={(v) => { field.onChange(v); field.onBlur(); }}>
                <SelectTrigger {...fieldAria("categoryId", err("categoryId"))} className="w-full">
                  <SelectValue placeholder="Select a category" />
                </SelectTrigger>
                <SelectContent>
                  {categories.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          />
        </FormField>
        <FormField id="description" label="Description" required error={err("description")} className="sm:col-span-2">
          <Textarea {...fieldAria("description", err("description"))} {...register("description")} rows={4} maxLength={5000} placeholder="Purpose and scope of the work." />
        </FormField>
      </Section>

      <Section title="Requirements" description="Material, specifications and quantity.">
        <FormField id="specifications" label="Required material / specifications" required error={err("specifications")} className="sm:col-span-2">
          <Textarea
            {...fieldAria("specifications", err("specifications"))}
            {...register("specifications")}
            rows={5}
            maxLength={5000}
            placeholder={"e.g. Star flex 13 oz, 4-colour print, 1440 dpi\nSize: 20 ft × 10 ft\nIron frame with welded joints"}
          />
        </FormField>
        <FormField id="quantity" label="Quantity" required error={err("quantity")}>
          <Input {...fieldAria("quantity", err("quantity"))} {...register("quantity")} inputMode="decimal" placeholder="e.g. 25" />
        </FormField>
        <FormField id="unit" label="Unit" required hint="e.g. pcs, sq ft, sets" error={err("unit")}>
          <Input {...fieldAria("unit", err("unit"), true)} {...register("unit")} list="unit-options" maxLength={30} />
          <datalist id="unit-options">
            {UNITS.map((u) => (
              <option key={u} value={u} />
            ))}
          </datalist>
        </FormField>
      </Section>

      <Section title="Delivery & schedule" description="All times are Pakistan Standard Time (PKT).">
        <FormField id="deliveryLocation" label="Delivery location" required error={err("deliveryLocation")} className="sm:col-span-2">
          <Input {...fieldAria("deliveryLocation", err("deliveryLocation"))} {...register("deliveryLocation")} maxLength={300} placeholder="e.g. District Central Office, Block 13, Federal B Area" />
        </FormField>
        <FormField id="publicationDate" label="Publication date" optional hint={published ? "Locked after publication." : "Leave empty to publish immediately."} error={err("publicationDate")}>
          <Input {...fieldAria("publicationDate", err("publicationDate"), true)} {...register("publicationDate")} readOnly={published} className="read-only:bg-muted read-only:text-muted-foreground" type="datetime-local" />
        </FormField>
        <FormField id="bidDeadline" label="Bid submission deadline" hint={published ? "Must stay in the future." : "Required to publish."} error={err("bidDeadline")}>
          <Input {...fieldAria("bidDeadline", err("bidDeadline"), true)} {...register("bidDeadline")} type="datetime-local" />
        </FormField>
        <FormField id="requiredDeliveryDate" label="Required delivery date" hint="Required to publish." error={err("requiredDeliveryDate")}>
          <Input {...fieldAria("requiredDeliveryDate", err("requiredDeliveryDate"), true)} {...register("requiredDeliveryDate")} type="date" />
        </FormField>
      </Section>

      <section className="rounded-xl border bg-card shadow-card">
        <header className="border-b px-5 py-4 sm:px-6">
          <h2 className="text-[0.95rem] font-semibold">Additional instructions</h2>
        </header>
        <div className="px-5 py-5 sm:px-6">
          <FormField id="additionalInstructions" label="Instructions for vendors" optional error={err("additionalInstructions")}>
            <Textarea {...fieldAria("additionalInstructions", err("additionalInstructions"))} {...register("additionalInstructions")} rows={4} maxLength={3000} placeholder="Site visit details, sample requirements, payment terms…" />
          </FormField>
        </div>
      </section>

      <div className="flex items-start gap-2.5 rounded-lg border bg-muted/40 px-4 py-3 text-sm text-muted-foreground">
        <Info className="mt-0.5 size-4 shrink-0 text-info" />
        <p>
          {published
            ? "Edits apply while bidding is open. The tender stays published; submitted bids and their versions are never changed."
            : "Documents (specifications, designs, images) can be attached on the tender page after saving. Once bidding closes, a tender can no longer be edited."}
        </p>
      </div>

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="outline" onClick={() => router.push(cancelHref)} disabled={pending}>
          Cancel
        </Button>
        {published ? (
          <Button type="submit" disabled={pending}>
            {pending ? <Loader2 className="animate-spin" /> : <Save />}
            Save changes
          </Button>
        ) : (
          <>
            <Button type="submit" variant="secondary" disabled={pending}>
              {pending && intent === "save" ? <Loader2 className="animate-spin" /> : null}
              Save as draft
            </Button>
            <Button type="button" onClick={submit("publish")} disabled={pending}>
              {pending && intent === "publish" ? <Loader2 className="animate-spin" /> : <Send />}
              Save &amp; publish
            </Button>
          </>
        )}
      </div>

      <Dialog open={confirmCritical !== null} onOpenChange={(open) => { if (!open && !pending) setConfirmCritical(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Change key terms of this tender?</DialogTitle>
            <DialogDescription>{confirmCritical?.message}</DialogDescription>
          </DialogHeader>
          <ul className="flex flex-wrap gap-1.5">
            {confirmCritical?.fields.map((field) => (
              <li key={field} className="rounded-md bg-warning-soft px-2 py-0.5 text-xs font-medium text-warning">{field}</li>
            ))}
          </ul>
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline" disabled={pending}>Go back</Button>
            </DialogClose>
            <Button onClick={() => confirmCritical && save("save", confirmCritical.values, true)} disabled={pending}>
              {pending ? <Loader2 className="animate-spin" /> : null}
              Confirm changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </form>
  );
}
