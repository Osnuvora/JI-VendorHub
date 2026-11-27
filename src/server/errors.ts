import "server-only";

import { Prisma } from "@/generated/prisma/client";
import type { FieldErrors } from "@/types";

/**
 * Framework-free error helpers, usable by services that are also exercised
 * outside Next.js (tests, CLI). Server Actions convert these to ActionResult
 * via runAction() in action-utils.ts.
 */

/** Business-rule failure with a user-facing message. */
export class ActionError extends Error {
  constructor(
    message: string,
    readonly fieldErrors?: FieldErrors,
  ) {
    super(message);
    this.name = "ActionError";
  }
}

export function isUniqueViolation(error: unknown, field?: string): boolean {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2002") {
    return false;
  }
  if (!field) return true;
  const target = JSON.stringify(error.meta ?? {});
  return target.includes(field);
}
