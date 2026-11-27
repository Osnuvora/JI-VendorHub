/**
 * Notification writer. Deliberately free of "server-only" so the closure
 * job (scripts/close-tenders.ts) can reuse it; it must still never be
 * imported from client code.
 *
 * Content rule: notifications never contain competing vendor identities,
 * prices or evaluation details.
 */
import type { NotificationType, Prisma } from "@/generated/prisma/client";

type Tx = Prisma.TransactionClient;

export type NotificationInput = {
  userId: string;
  type: NotificationType;
  title: string;
  body: string;
  href?: string;
  /** Optional idempotency key; duplicates are silently skipped. */
  dedupeKey?: string;
};

export async function createNotifications(tx: Tx, items: NotificationInput[]): Promise<void> {
  if (items.length === 0) return;
  await tx.notification.createMany({
    data: items.map((n) => ({ ...n, href: n.href ?? null, dedupeKey: n.dedupeKey ?? null })),
    skipDuplicates: true,
  });
}

/** Active admin user ids (recipients of admin notifications). */
export async function activeAdminIds(tx: Tx): Promise<string[]> {
  const admins = await tx.user.findMany({ where: { role: "ADMIN", isActive: true }, select: { id: true } });
  return admins.map((a) => a.id);
}

/** User ids of vendors who submitted a bid on a tender (tender participants). */
export async function bidderVendorUsers(tx: Tx, tenderId: string) {
  const rows = await tx.bid.findMany({
    where: { tenderId, versionCount: { gt: 0 } },
    select: { vendorId: true, vendor: { select: { userId: true } } },
  });
  return rows.map((r) => ({ vendorId: r.vendorId, userId: r.vendor.userId }));
}
