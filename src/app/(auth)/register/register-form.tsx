"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useState, useTransition } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";

import { CategoryPicker, type PickerCategory } from "@/components/forms/category-picker";
import { applyServerErrors, fieldAria, FormAlert, FormField, SubmitButton } from "@/components/forms/form-field";
import { PasswordInput } from "@/components/forms/password-input";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { vendorRegistrationSchema, type VendorRegistrationInput } from "@/lib/validations/auth";
import { registerVendorAction } from "@/server/auth/actions";

function FormSection({ step, title, description, children }: { step: number; title: string; description: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border bg-card shadow-card">
      <header className="flex items-start gap-3.5 border-b px-5 py-4 sm:px-6">
        <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-semibold text-accent-foreground tabular">
          {step}
        </span>
        <div>
          <h2 className="text-[0.95rem] font-semibold">{title}</h2>
          <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>
        </div>
      </header>
      <div className="grid grid-cols-1 gap-5 px-5 py-5 sm:grid-cols-2 sm:px-6">{children}</div>
    </section>
  );
}

export function RegisterForm({ categories }: { categories: PickerCategory[] }) {
  const [pending, startTransition] = useTransition();
  const [formError, setFormError] = useState<string | null>(null);

  const form = useForm<VendorRegistrationInput>({
    resolver: zodResolver(vendorRegistrationSchema),
    mode: "onTouched",
    defaultValues: {
      businessName: "",
      contactPerson: "",
      email: "",
      phone: "",
      address: "",
      city: "Karachi",
      ntn: "",
      description: "",
      categoryIds: [],
      password: "",
      confirmPassword: "",
    },
  });
  const { register, formState: { errors } } = form;
  const err = (name: keyof VendorRegistrationInput) => errors[name]?.message;

  const onSubmit = form.handleSubmit((values) => {
    setFormError(null);
    startTransition(async () => {
      const result = await registerVendorAction(values);
      if (!result.ok) {
        setFormError(result.error);
        applyServerErrors(form, result);
      }
    });
  });

  const descriptionLength = useWatch({ control: form.control, name: "description" }).length;

  return (
    <form method="post" onSubmit={onSubmit} className="flex flex-col gap-6" noValidate>
      {formError ? <FormAlert title="We couldn't submit your application">{formError}</FormAlert> : null}

      <FormSection step={1} title="Business details" description="How your business appears to the procurement office.">
        <FormField id="businessName" label="Business name" required error={err("businessName")} className="sm:col-span-2">
          <Input {...fieldAria("businessName", err("businessName"))} {...register("businessName")} autoComplete="organization" maxLength={120} />
        </FormField>
        <FormField id="ntn" label="NTN" optional hint="National Tax Number, e.g. 1234567-8" error={err("ntn")}>
          <Input {...fieldAria("ntn", err("ntn"), true)} {...register("ntn")} maxLength={20} />
        </FormField>
        <FormField id="city" label="City" required error={err("city")}>
          <Input {...fieldAria("city", err("city"))} {...register("city")} autoComplete="address-level2" maxLength={60} />
        </FormField>
        <FormField id="address" label="Business address" required error={err("address")} className="sm:col-span-2">
          <Input {...fieldAria("address", err("address"))} {...register("address")} autoComplete="street-address" maxLength={300} />
        </FormField>
        <FormField
          id="description"
          label="Business description"
          required
          hint={`Describe your services, capacity and experience. ${descriptionLength}/2000`}
          error={err("description")}
          className="sm:col-span-2"
        >
          <Textarea {...fieldAria("description", err("description"), true)} {...register("description")} rows={4} maxLength={2000} />
        </FormField>
      </FormSection>

      <FormSection step={2} title="Contact person" description="Visible only to the procurement office, never to other vendors.">
        <FormField id="contactPerson" label="Owner / contact person" required error={err("contactPerson")} className="sm:col-span-2">
          <Input {...fieldAria("contactPerson", err("contactPerson"))} {...register("contactPerson")} autoComplete="name" maxLength={80} />
        </FormField>
        <FormField id="email" label="Email address" required hint="You will sign in with this email." error={err("email")}>
          <Input {...fieldAria("email", err("email"), true)} {...register("email")} type="email" autoComplete="email" inputMode="email" maxLength={254} />
        </FormField>
        <FormField id="phone" label="Phone number" required error={err("phone")}>
          <Input {...fieldAria("phone", err("phone"))} {...register("phone")} type="tel" autoComplete="tel" inputMode="tel" placeholder="0300 1234567" maxLength={20} />
        </FormField>
      </FormSection>

      <section className="rounded-xl border bg-card shadow-card">
        <header className="flex items-start gap-3.5 border-b px-5 py-4 sm:px-6">
          <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-semibold text-accent-foreground">3</span>
          <div>
            <h2 className="text-[0.95rem] font-semibold">Service categories <span className="text-destructive">*</span></h2>
            <p className="mt-0.5 text-sm text-muted-foreground">Select every category your business can supply.</p>
          </div>
        </header>
        <div className="px-5 py-5 sm:px-6">
          <Controller
            control={form.control}
            name="categoryIds"
            render={({ field, fieldState }) => (
              <>
                <CategoryPicker id="categoryIds" categories={categories} value={field.value} onChange={(v) => { field.onChange(v); field.onBlur(); }} invalid={Boolean(fieldState.error)} />
                {fieldState.error ? <p role="alert" className="mt-2 text-[0.8rem] font-medium text-destructive">{fieldState.error.message}</p> : null}
              </>
            )}
          />
        </div>
      </section>

      <FormSection step={4} title="Account security" description="At least 10 characters, including letters and numbers.">
        <FormField id="password" label="Password" required error={err("password")}>
          <PasswordInput {...fieldAria("password", err("password"))} {...register("password")} autoComplete="new-password" maxLength={128} />
        </FormField>
        <FormField id="confirmPassword" label="Confirm password" required error={err("confirmPassword")}>
          <PasswordInput {...fieldAria("confirmPassword", err("confirmPassword"))} {...register("confirmPassword")} autoComplete="new-password" maxLength={128} />
        </FormField>
      </FormSection>

      <div className="flex flex-col-reverse items-stretch gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs text-muted-foreground">
          By submitting, you confirm the information provided is accurate.
        </p>
        <SubmitButton pending={pending} pendingLabel="Submitting…" size="lg">
          Submit application
        </SubmitButton>
      </div>
    </form>
  );
}
