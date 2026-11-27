import "server-only";

import { redirect } from "next/navigation";

import { getSessionUser, type SessionUser } from "@/lib/auth/session";

/**
 * Data Access Layer guards. Every protected page, Server Action and Route
 * Handler calls one of these; hiding UI is never relied on for security.
 */

export function homeFor(user: Pick<SessionUser, "role">): string {
  return user.role === "ADMIN" ? "/admin" : "/vendor";
}

/** For pages: redirect to login when signed out. */
export async function requireUser(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  return user;
}

export async function requireAdmin(): Promise<SessionUser> {
  const user = await requireUser();
  if (user.role !== "ADMIN") redirect(homeFor(user));
  return user;
}

export type VendorSessionUser = SessionUser & {
  role: "VENDOR";
  vendorProfileId: string;
  vendorStatus: NonNullable<SessionUser["vendorStatus"]>;
};

export async function requireVendor(): Promise<VendorSessionUser> {
  const user = await requireUser();
  if (user.role !== "VENDOR" || !user.vendorProfileId || !user.vendorStatus) {
    redirect(homeFor(user));
  }
  return user as VendorSessionUser;
}

/** Thrown by action guards; caught by the action wrapper and shown as an error. */
export class AuthorizationError extends Error {
  constructor(message = "You are not authorised to perform this action.") {
    super(message);
    this.name = "AuthorizationError";
  }
}

/** For Server Actions / Route Handlers: throw instead of redirecting. */
export async function assertAdmin(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user || user.role !== "ADMIN") throw new AuthorizationError();
  return user;
}

export async function assertVendor(): Promise<VendorSessionUser> {
  const user = await getSessionUser();
  if (!user || user.role !== "VENDOR" || !user.vendorProfileId || !user.vendorStatus) {
    throw new AuthorizationError();
  }
  return user as VendorSessionUser;
}
