"use server";

import { redirect } from "next/navigation";

import { LOCKOUT_MINUTES, MAX_FAILED_LOGINS } from "@/lib/auth/constants";
import { homeFor } from "@/lib/auth/dal";
import { getDummyHash, hashPassword, verifyPassword } from "@/lib/auth/password";
import {
  createSession,
  destroySession,
  getSessionUser,
  revokeUserSessions,
} from "@/lib/auth/session";
import { db } from "@/lib/db";
import { safeRedirectPath } from "@/lib/paths";
import {
  changePasswordSchema,
  loginSchema,
  vendorRegistrationSchema,
  type ChangePasswordInput,
  type VendorRegistrationInput,
} from "@/lib/validations/auth";
import { ActionError, isUniqueViolation, parseInput, runAction } from "@/server/action-utils";
import { recordAudit } from "@/server/audit";
import type { ActionResult } from "@/types";

const INVALID_CREDENTIALS = "Incorrect email or password.";

/** Login form action (works with useActionState and without JavaScript). */
export async function loginAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const { email, password } = parseInput(loginSchema, {
      email: formData.get("email") ?? "",
      password: formData.get("password") ?? "",
    });

    const user = await db.user.findUnique({
      where: { email },
      select: {
        id: true,
        role: true,
        isActive: true,
        passwordHash: true,
        failedLoginAttempts: true,
        lockedUntil: true,
      },
    });

    if (!user) {
      // Equalise timing so attackers cannot enumerate registered emails.
      await verifyPassword(password, await getDummyHash());
      throw new ActionError(INVALID_CREDENTIALS);
    }

    const now = new Date();
    if (user.lockedUntil && user.lockedUntil > now) {
      const minutes = Math.ceil((user.lockedUntil.getTime() - now.getTime()) / 60_000);
      throw new ActionError(
        `Too many failed attempts. Please try again in ${minutes} minute${minutes === 1 ? "" : "s"}.`,
      );
    }

    const valid = await verifyPassword(password, user.passwordHash);
    if (!valid) {
      const attempts = user.failedLoginAttempts + 1;
      const lock = attempts >= MAX_FAILED_LOGINS;
      await db.user.update({
        where: { id: user.id },
        data: {
          failedLoginAttempts: lock ? 0 : attempts,
          lockedUntil: lock ? new Date(now.getTime() + LOCKOUT_MINUTES * 60_000) : null,
        },
      });
      throw new ActionError(INVALID_CREDENTIALS);
    }

    if (!user.isActive) {
      throw new ActionError("This account has been disabled. Please contact the administrator.");
    }

    await db.user.update({
      where: { id: user.id },
      data: { failedLoginAttempts: 0, lockedUntil: null, lastLoginAt: now },
    });
    await createSession(user.id);

    redirect(safeRedirectPath(formData.get("next"), homeFor(user)));
  });
}

export async function logoutAction(): Promise<void> {
  await destroySession();
  redirect("/login");
}

/** Public vendor self-registration. Always creates a VENDOR with PENDING status. */
export async function registerVendorAction(input: VendorRegistrationInput): Promise<ActionResult> {
  return runAction(async () => {
    const data = parseInput(vendorRegistrationSchema, input);

    const categories = await db.serviceCategory.findMany({
      where: { id: { in: data.categoryIds }, isActive: true },
      select: { id: true },
    });
    if (categories.length !== new Set(data.categoryIds).size) {
      throw new ActionError("One or more selected categories are no longer available.", {
        categoryIds: ["Please review your category selection."],
      });
    }

    const existing = await db.user.findUnique({ where: { email: data.email }, select: { id: true } });
    if (existing) {
      throw new ActionError("An account with this email already exists.", {
        email: ["An account with this email already exists. Try signing in instead."],
      });
    }

    const passwordHash = await hashPassword(data.password);

    let userId: string;
    try {
      userId = await db.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: {
            email: data.email,
            name: data.contactPerson,
            passwordHash,
            role: "VENDOR",
            vendorProfile: {
              create: {
                businessName: data.businessName,
                contactPerson: data.contactPerson,
                phone: data.phone,
                address: data.address,
                city: data.city,
                ntn: data.ntn || null,
                description: data.description,
                status: "PENDING",
                categories: {
                  create: categories.map((c) => ({ categoryId: c.id })),
                },
              },
            },
          },
          select: { id: true, vendorProfile: { select: { id: true } } },
        });
        await recordAudit(
          {
            actorId: user.id,
            action: "VENDOR_REGISTERED",
            entityType: "Vendor",
            entityId: user.vendorProfile!.id,
            summary: `${data.businessName} submitted a vendor application`,
          },
          tx,
        );
        return user.id;
      });
    } catch (error) {
      if (isUniqueViolation(error, "email")) {
        throw new ActionError("An account with this email already exists.", {
          email: ["An account with this email already exists. Try signing in instead."],
        });
      }
      throw error;
    }

    await createSession(userId);
    redirect("/register/success");
  });
}

export async function changePasswordAction(input: ChangePasswordInput): Promise<ActionResult> {
  return runAction(async () => {
    const sessionUser = await getSessionUser();
    if (!sessionUser) throw new ActionError("Your session has expired. Please sign in again.");

    const data = parseInput(changePasswordSchema, input);
    const user = await db.user.findUniqueOrThrow({
      where: { id: sessionUser.id },
      select: { passwordHash: true },
    });

    if (!(await verifyPassword(data.currentPassword, user.passwordHash))) {
      throw new ActionError("Current password is incorrect.", {
        currentPassword: ["Current password is incorrect."],
      });
    }

    await db.user.update({
      where: { id: sessionUser.id },
      data: { passwordHash: await hashPassword(data.newPassword) },
    });
    // Sign out other devices; keep this session.
    await revokeUserSessions(sessionUser.id, true);
    await recordAudit({
      actorId: sessionUser.id,
      action: "PASSWORD_CHANGED",
      entityType: "User",
      entityId: sessionUser.id,
      summary: `${sessionUser.name} changed their password`,
    });

    return { ok: true, message: "Password updated. Other devices have been signed out." };
  });
}
