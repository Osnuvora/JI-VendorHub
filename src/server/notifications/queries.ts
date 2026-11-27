import "server-only";

import { db } from "@/lib/db";

/* Caller passes the user id from the verified session — never from input. */

export async function countUnreadNotifications(userId: string): Promise<number> {
  return db.notification.count({ where: { userId, readAt: null } });
}

export async function listNotifications(userId: string, take = 50) {
  return db.notification.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    take,
    select: { id: true, type: true, title: true, body: true, href: true, readAt: true, createdAt: true },
  });
}

export type NotificationItem = Awaited<ReturnType<typeof listNotifications>>[number];
