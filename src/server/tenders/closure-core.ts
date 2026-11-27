/**
 * Automatic bid closure. Idempotent and safe to run concurrently or
 * repeatedly: each tender is flipped PUBLISHED → CLOSED by a conditional
 * update, and side effects (audit, notifications) only run for the caller
 * whose update succeeded. Notifications also carry dedupe keys.
 *
 * Free of "server-only" so the CLI (scripts/close-tenders.ts) can reuse it.
 * Callers: the cron Route Handler, the CLI, and lazily every tender page
 * and bid submission (see closure.ts).
 */
import type { PrismaClient } from "@/generated/prisma/client";
import { activeAdminIds, createNotifications, invitedVendorUsers } from "@/server/notifications/core";

export type ClosureResult = { closed: { id: string; referenceNumber: string }[] };

export async function closeDueTenders(client: PrismaClient): Promise<ClosureResult> {
  // One round trip: due tenders and the database clock that decided they are
  // due (the database clock is authoritative). Runs on most page views, so
  // the common "nothing due" case must stay cheap.
  const due = await client.$queryRaw<{ id: string; now: Date }[]>`
    SELECT "id", (now() AT TIME ZONE 'UTC') AS now
    FROM "Tender"
    WHERE "status" = 'PUBLISHED' AND "bidDeadline" <= (now() AT TIME ZONE 'UTC')
    LIMIT 100`;
  if (due.length === 0) return { closed: [] };
  const now = due[0].now;

  const closed: ClosureResult["closed"] = [];
  for (const { id } of due) {
    const result = await client.$transaction(async (tx) => {
      const updated = await tx.tender.updateMany({
        where: { id, status: "PUBLISHED", bidDeadline: { lte: now } },
        data: { status: "CLOSED", closedAt: now },
      });
      if (updated.count === 0) return null; // someone else closed it

      const tender = await tx.tender.findUniqueOrThrow({
        where: { id },
        select: { referenceNumber: true, title: true, _count: { select: { bids: true } } },
      });
      await tx.auditLog.create({
        data: {
          actorId: null,
          action: "TENDER_CLOSED",
          entityType: "Tender",
          entityId: id,
          summary: `Bidding closed for tender ${tender.referenceNumber} — ${tender.title}`,
          metadata: { bidCount: tender._count.bids, closedAt: now.toISOString() },
        },
      });

      const vendors = await invitedVendorUsers(tx, id);
      const admins = await activeAdminIds(tx);
      await createNotifications(tx, [
        ...vendors.map((v) => ({
          userId: v.userId,
          type: "DEADLINE_PASSED" as const,
          title: "Bidding has closed",
          body: `The submission deadline for ${tender.referenceNumber} — ${tender.title} has passed. Bids are now sealed for evaluation.`,
          href: `/vendor/tenders/${id}`,
          dedupeKey: `closed:${id}:${v.userId}`,
        })),
        ...admins.map((userId) => ({
          userId,
          type: "DEADLINE_PASSED" as const,
          title: "Tender ready for evaluation",
          body: `Bidding closed for ${tender.referenceNumber} — ${tender.title} with ${tender._count.bids} bid${tender._count.bids === 1 ? "" : "s"}.`,
          href: `/admin/tenders/${id}/bids`,
          dedupeKey: `closed:${id}:${userId}`,
        })),
      ]);
      return { id, referenceNumber: tender.referenceNumber };
    });
    if (result) closed.push(result);
  }
  return { closed };
}
