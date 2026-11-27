"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";

import { AuthorizationError } from "@/lib/auth/dal";
import { getSessionUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { safeRedirectPath } from "@/lib/paths";
import { idField } from "@/lib/validations/common";
import { parseInput, runAction } from "@/server/action-utils";
import type { ActionResult } from "@/types";

async function assertUser() {
  const user = await getSessionUser();
  if (!user) throw new AuthorizationError("Please sign in again.");
  return user;
}

/** Mark one of the caller's own notifications read and follow its link. */
export async function openNotificationAction(notificationId: string): Promise<ActionResult> {
  return runAction(async () => {
    const user = await assertUser();
    const id = parseInput(idField, notificationId);
    // Scoped by userId: another user's notification id simply matches nothing.
    const notification = await db.notification.findFirst({ where: { id, userId: user.id }, select: { href: true, readAt: true } });
    if (!notification) return { ok: false, error: "Notification not found." };
    if (!notification.readAt) {
      await db.notification.updateMany({ where: { id, userId: user.id, readAt: null }, data: { readAt: new Date() } });
    }
    const home = user.role === "ADMIN" ? "/admin" : "/vendor";
    redirect(safeRedirectPath(notification.href, home));
  });
}

export async function markAllNotificationsReadAction(): Promise<ActionResult> {
  return runAction(async () => {
    const user = await assertUser();
    const { count } = await db.notification.updateMany({
      where: { userId: user.id, readAt: null },
      data: { readAt: new Date() },
    });
    refresh();
    return { ok: true, message: count ? "All notifications marked as read." : "No unread notifications." };
  });
}
