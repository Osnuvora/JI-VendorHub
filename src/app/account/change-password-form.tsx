"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useState, useTransition } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";

import { applyServerErrors, fieldAria, FormAlert, FormField, SubmitButton } from "@/components/forms/form-field";
import { PasswordInput } from "@/components/forms/password-input";
import { changePasswordSchema, type ChangePasswordInput } from "@/lib/validations/auth";
import { changePasswordAction } from "@/server/auth/actions";

export function ChangePasswordForm() {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const form = useForm<ChangePasswordInput>({
    resolver: zodResolver(changePasswordSchema),
    mode: "onTouched",
    defaultValues: { currentPassword: "", newPassword: "", confirmPassword: "" },
  });
  const errors = form.formState.errors;

  const onSubmit = form.handleSubmit((values) => {
    setError(null);
    startTransition(async () => {
      const result = await changePasswordAction(values);
      if (!result.ok) {
        setError(result.fieldErrors ? null : result.error);
        applyServerErrors(form, result);
        return;
      }
      toast.success(result.message ?? "Password updated.");
      form.reset();
    });
  });

  return (
    <form method="post" onSubmit={onSubmit} className="flex flex-col gap-5" noValidate>
      {error ? <FormAlert>{error}</FormAlert> : null}
      <FormField id="currentPassword" label="Current password" error={errors.currentPassword?.message}>
        <PasswordInput {...fieldAria("currentPassword", errors.currentPassword?.message)} {...form.register("currentPassword")} autoComplete="current-password" />
      </FormField>
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
        <FormField id="newPassword" label="New password" hint="10+ characters, letters and numbers." error={errors.newPassword?.message}>
          <PasswordInput {...fieldAria("newPassword", errors.newPassword?.message, true)} {...form.register("newPassword")} autoComplete="new-password" />
        </FormField>
        <FormField id="confirmPassword" label="Confirm new password" error={errors.confirmPassword?.message}>
          <PasswordInput {...fieldAria("confirmPassword", errors.confirmPassword?.message)} {...form.register("confirmPassword")} autoComplete="new-password" />
        </FormField>
      </div>
      <div className="flex justify-end">
        <SubmitButton pending={pending} pendingLabel="Updating…">Update password</SubmitButton>
      </div>
    </form>
  );
}
