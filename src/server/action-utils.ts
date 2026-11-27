import "server-only";

import { unstable_rethrow } from "next/navigation";
import type { z } from "zod";

import { AuthorizationError } from "@/lib/auth/dal";
import { ActionError } from "@/server/errors";
import type { ActionResult, FieldErrors } from "@/types";

export { ActionError, isUniqueViolation } from "@/server/errors";

export function fieldErrorsFrom(error: z.ZodError): FieldErrors {
  const out: FieldErrors = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".") || "_form";
    (out[key] ??= []).push(issue.message);
  }
  return out;
}

/** Parse untrusted input or throw an ActionError carrying field errors. */
export function parseInput<S extends z.ZodType>(schema: S, input: unknown): z.output<S> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    throw new ActionError("Please correct the highlighted fields.", fieldErrorsFrom(parsed.error));
  }
  return parsed.data;
}

/**
 * Wrap a Server Action body: converts known errors into an ActionResult so
 * the client never sees stack traces, while letting redirect() propagate.
 */
export async function runAction(fn: () => Promise<ActionResult | void>): Promise<ActionResult> {
  try {
    return (await fn()) ?? { ok: true };
  } catch (error) {
    unstable_rethrow(error);
    if (error instanceof ActionError) {
      return { ok: false, error: error.message, fieldErrors: error.fieldErrors };
    }
    if (error instanceof AuthorizationError) {
      return { ok: false, error: error.message };
    }
    console.error("[action] unexpected error", error);
    return { ok: false, error: "Something went wrong. Please try again." };
  }
}
