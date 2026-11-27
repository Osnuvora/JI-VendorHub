"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { ClipboardList } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useForm } from "react-hook-form";

import { applyServerErrors, fieldAria, FormAlert, FormField, SubmitButton } from "@/components/forms/form-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { createWorkOrderSchema, type CreateWorkOrderInput } from "@/lib/validations/work-order";
import { createWorkOrderAction } from "@/server/work-orders/actions";

export function WorkOrderForm({
  tenderId,
  defaults,
  minDate,
}: {
  tenderId: string;
  defaults: CreateWorkOrderInput;
  minDate: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [formError, setFormError] = useState<string | null>(null);
  const form = useForm<CreateWorkOrderInput>({
    resolver: zodResolver(createWorkOrderSchema),
    mode: "onTouched",
    defaultValues: defaults,
  });
  const err = (k: keyof CreateWorkOrderInput) => form.formState.errors[k]?.message;

  const onSubmit = form.handleSubmit((values) => {
    setFormError(null);
    startTransition(async () => {
      const result = await createWorkOrderAction(tenderId, values);
      if (result && !result.ok) {
        setFormError(result.error);
        applyServerErrors(form, result);
      }
    });
  });

  return (
    <form method="post" onSubmit={onSubmit} noValidate className="flex flex-col gap-6">
      {formError ? <FormAlert>{formError}</FormAlert> : null}
      <section className="rounded-xl border bg-card shadow-card">
        <header className="border-b px-5 py-4 sm:px-6">
          <h2 className="text-[0.95rem] font-semibold">Work order details</h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Price, specifications and quantity are copied from the award and cannot be changed.
          </p>
        </header>
        <div className="grid grid-cols-1 gap-5 px-5 py-5 sm:px-6">
          <FormField
            id="requiredCompletionDate"
            label="Required completion date"
            required
            error={err("requiredCompletionDate")}
            hint="Suggested from the agreed delivery duration."
            className="sm:max-w-xs"
          >
            <Input
              {...fieldAria("requiredCompletionDate", err("requiredCompletionDate"), true)}
              {...form.register("requiredCompletionDate")}
              type="date"
              min={minDate}
            />
          </FormField>
          <FormField id="workInstructions" label="Work instructions" required error={err("workInstructions")} hint="Shared with the vendor.">
            <Textarea
              {...fieldAria("workInstructions", err("workInstructions"), true)}
              {...form.register("workInstructions")}
              rows={6}
              maxLength={5000}
              placeholder="Site contact, installation timings, safety requirements, delivery acceptance process…"
            />
          </FormField>
          <FormField id="adminNotes" label="Admin notes" optional error={err("adminNotes")} hint="Private — never shown to the vendor.">
            <Textarea {...fieldAria("adminNotes", err("adminNotes"), true)} {...form.register("adminNotes")} rows={3} maxLength={2000} />
          </FormField>
        </div>
      </section>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" disabled={pending} onClick={() => router.push(`/admin/tenders/${tenderId}`)}>
          Cancel
        </Button>
        <SubmitButton pending={pending} pendingLabel="Issuing…">
          <ClipboardList /> Issue work order
        </SubmitButton>
      </div>
    </form>
  );
}
