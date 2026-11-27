"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Lock } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";

import { CategoryPicker, type PickerCategory } from "@/components/forms/category-picker";
import { applyServerErrors, fieldAria, FormAlert, FormField, SubmitButton } from "@/components/forms/form-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  vendorAdminUpdateSchema,
  vendorSelfUpdateSchema,
  type VendorAdminUpdateInput,
} from "@/lib/validations/vendor";
import { adminUpdateVendorAction, updateOwnVendorProfileAction } from "@/server/vendors/actions";

type Props =
  | { mode: "admin"; vendorId: string; defaults: VendorAdminUpdateInput; categories: PickerCategory[]; cancelHref: string }
  | { mode: "self"; defaults: VendorAdminUpdateInput; categoryNames: string[] };

/**
 * Vendor details form. In "admin" mode every field is editable; in "self"
 * mode business name, email and categories are read-only (and the server
 * action ignores them regardless).
 */
export function VendorProfileForm(props: Props) {
  const router = useRouter();
  const isAdmin = props.mode === "admin";
  const [pending, startTransition] = useTransition();
  const [formError, setFormError] = useState<string | null>(null);

  const form = useForm<VendorAdminUpdateInput>({
    // Self mode validates only the fields a vendor can change.
    resolver: zodResolver(isAdmin ? vendorAdminUpdateSchema : (vendorSelfUpdateSchema as unknown as typeof vendorAdminUpdateSchema)),
    mode: "onTouched",
    defaultValues: props.defaults,
  });
  const { register, formState: { errors } } = form;
  const err = (name: keyof VendorAdminUpdateInput) => errors[name]?.message;

  const onSubmit = form.handleSubmit((values) => {
    setFormError(null);
    startTransition(async () => {
      const result =
        props.mode === "admin"
          ? await adminUpdateVendorAction(props.vendorId, values)
          : await updateOwnVendorProfileAction(values);
      if (!result.ok) {
        setFormError(result.error);
        applyServerErrors(form, result);
        return;
      }
      toast.success(result.message ?? "Saved.");
      form.reset(values);
      if (props.mode === "admin") router.push(`/admin/vendors/${props.vendorId}`);
      else router.refresh();
    });
  });

  const readOnly = (label: string, value: string, className?: string) => (
    <div className={className}>
      <p className="flex items-center gap-1.5 text-sm font-medium">
        {label} <Lock className="size-3 text-muted-foreground" aria-label="Read only" />
      </p>
      <p className="mt-1.5 flex h-9 items-center rounded-lg border border-dashed bg-muted/50 px-3 text-sm text-muted-foreground">
        {value}
      </p>
    </div>
  );

  return (
    <form method="post" onSubmit={onSubmit} className="flex flex-col gap-6" noValidate>
      {formError ? <FormAlert>{formError}</FormAlert> : null}

      <section className="rounded-xl border bg-card shadow-card">
        <header className="border-b px-5 py-4 sm:px-6">
          <h2 className="text-[0.95rem] font-semibold">Business details</h2>
          {!isAdmin ? (
            <p className="mt-0.5 text-sm text-muted-foreground">
              To change your business name, email or categories, please contact the procurement office.
            </p>
          ) : null}
        </header>
        <div className="grid grid-cols-1 gap-5 px-5 py-5 sm:grid-cols-2 sm:px-6">
          {isAdmin ? (
            <FormField id="businessName" label="Business name" required error={err("businessName")} className="sm:col-span-2">
              <Input {...fieldAria("businessName", err("businessName"))} {...register("businessName")} maxLength={120} />
            </FormField>
          ) : (
            readOnly("Business name", props.defaults.businessName, "sm:col-span-2")
          )}
          <FormField id="ntn" label="NTN" optional error={err("ntn")}>
            <Input {...fieldAria("ntn", err("ntn"))} {...register("ntn")} maxLength={20} />
          </FormField>
          <FormField id="city" label="City" required error={err("city")}>
            <Input {...fieldAria("city", err("city"))} {...register("city")} maxLength={60} />
          </FormField>
          <FormField id="address" label="Business address" required error={err("address")} className="sm:col-span-2">
            <Input {...fieldAria("address", err("address"))} {...register("address")} maxLength={300} />
          </FormField>
          <FormField id="description" label="Business description" required error={err("description")} className="sm:col-span-2">
            <Textarea {...fieldAria("description", err("description"))} {...register("description")} rows={5} maxLength={2000} />
          </FormField>
        </div>
      </section>

      <section className="rounded-xl border bg-card shadow-card">
        <header className="border-b px-5 py-4 sm:px-6">
          <h2 className="text-[0.95rem] font-semibold">Contact</h2>
        </header>
        <div className="grid grid-cols-1 gap-5 px-5 py-5 sm:grid-cols-2 sm:px-6">
          <FormField id="contactPerson" label="Owner / contact person" required error={err("contactPerson")} className="sm:col-span-2">
            <Input {...fieldAria("contactPerson", err("contactPerson"))} {...register("contactPerson")} maxLength={80} />
          </FormField>
          {isAdmin ? (
            <FormField id="email" label="Email address" required hint="Used by the vendor to sign in." error={err("email")}>
              <Input {...fieldAria("email", err("email"), true)} {...register("email")} type="email" maxLength={254} />
            </FormField>
          ) : (
            readOnly("Email address", props.defaults.email)
          )}
          <FormField id="phone" label="Phone number" required error={err("phone")}>
            <Input {...fieldAria("phone", err("phone"))} {...register("phone")} type="tel" maxLength={20} />
          </FormField>
        </div>
      </section>

      <section className="rounded-xl border bg-card shadow-card">
        <header className="border-b px-5 py-4 sm:px-6">
          <h2 className="text-[0.95rem] font-semibold">Service categories</h2>
        </header>
        <div className="px-5 py-5 sm:px-6">
          {props.mode === "admin" ? (
            <Controller
              control={form.control}
              name="categoryIds"
              render={({ field, fieldState }) => (
                <>
                  <CategoryPicker id="categoryIds" categories={props.categories} value={field.value} onChange={field.onChange} invalid={Boolean(fieldState.error)} />
                  {fieldState.error ? <p role="alert" className="mt-2 text-[0.8rem] font-medium text-destructive">{fieldState.error.message}</p> : null}
                </>
              )}
            />
          ) : (
            <div className="flex flex-wrap gap-2">
              {props.categoryNames.map((name) => (
                <span key={name} className="inline-flex h-7 items-center rounded-md bg-secondary px-2.5 text-sm font-medium text-secondary-foreground">
                  {name}
                </span>
              ))}
            </div>
          )}
        </div>
      </section>

      <div className="flex justify-end gap-2">
        {props.mode === "admin" ? (
          <Button type="button" variant="outline" onClick={() => router.push(props.cancelHref)} disabled={pending}>
            Cancel
          </Button>
        ) : null}
        <SubmitButton pending={pending} pendingLabel="Saving…">
          Save changes
        </SubmitButton>
      </div>
    </form>
  );
}
