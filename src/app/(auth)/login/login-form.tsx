"use client";

import { useActionState, useState } from "react";

import { fieldAria, FormAlert, FormField, SubmitButton } from "@/components/forms/form-field";
import { PasswordInput } from "@/components/forms/password-input";
import { Input } from "@/components/ui/input";
import { loginAction } from "@/server/auth/actions";

export function LoginForm({ next }: { next: string }) {
  const [state, formAction, pending] = useActionState(loginAction, null);
  // Controlled so the email survives React's post-action form reset.
  const [email, setEmail] = useState("");
  const errors = state && !state.ok ? state.fieldErrors : undefined;
  const emailError = errors?.email?.[0];
  const passwordError = errors?.password?.[0];

  return (
    <form action={formAction} className="flex flex-col gap-5" noValidate>
      {state && !state.ok && !emailError && !passwordError ? <FormAlert>{state.error}</FormAlert> : null}
      {next ? <input type="hidden" name="next" value={next} /> : null}

      <FormField id="email" label="Email address" error={emailError}>
        <Input
          {...fieldAria("email", emailError)}
          name="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          type="email"
          autoComplete="email"
          inputMode="email"
          placeholder="you@business.com"
          required
          autoFocus
          maxLength={254}
        />
      </FormField>

      <FormField id="password" label="Password" error={passwordError}>
        <PasswordInput
          {...fieldAria("password", passwordError)}
          name="password"
          autoComplete="current-password"
          required
          maxLength={128}
        />
      </FormField>

      <SubmitButton pending={pending} pendingLabel="Signing in…" size="lg" className="mt-1 w-full">
        Sign in
      </SubmitButton>
      <p className="text-center text-xs text-muted-foreground">
        Forgot your password? Please contact the procurement office.
      </p>
    </form>
  );
}
