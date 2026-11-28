import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import type { TenderStatusValue } from "@/lib/constants";
import { db } from "@/lib/db";
import { ACTIVE_WORK_ORDER_STATUSES, archiveBlockReason, deleteBlockReason } from "@/lib/tender-lifecycle";
import { recordAudit } from "@/server/audit";
import { ActionError } from "@/server/errors";
import { storage } from "@/server/storage";

/*
 * Tender archive / restore / hard delete. Framework-free so it can be tested
 * directly; callers MUST authorise as ADMIN first (see actions.ts).
 *
 * Every operation locks the tender row FOR UPDATE and re-checks the rules from
 * the database, so a bid, award or work order created concurrently cannot
 * slip past the checks.
 */

type Tx = Prisma.TransactionClient;
export type TenderAdminActor = { id: string };

const NOT_FOUND = "Tender not found.";

async function lockTender(tx: Tx, id: string) {
  const [row] = await tx.$queryRaw<{ id: string; now: Date }[]>`
    SELECT "id", (now() AT TIME ZONE 'UTC') AS now FROM "Tender" WHERE "id" = ${id} FOR UPDATE`;
  if (!row) throw new ActionError(NOT_FOUND);
  return row.now;
}

/** Facts needed by the archive/delete rules, read inside the transaction. */
async function readFacts(tx: Tx, id: string) {
  const t = await tx.tender.findUnique({
    where: { id },
    select: {
      status: true,
      title: true,
      referenceNumber: true,
      publishedAt: true,
      archivedAt: true,
      award: { select: { id: true } },
      _count: {
        select: {
          bids: true,
          invitations: true,
          workOrders: true,
        },
      },
    },
  });
  if (!t) throw new ActionError(NOT_FOUND);
  const activeWorkOrders = await tx.workOrder.count({
    where: { tenderId: id, status: { in: [...ACTIVE_WORK_ORDER_STATUSES] } },
  });
  return { ...t, status: t.status as TenderStatusValue, activeWorkOrders };
}

export async function archiveTender(admin: TenderAdminActor, id: string) {
  return db.$transaction(async (tx) => {
    const now = await lockTender(tx, id);
    const t = await readFacts(tx, id);
    const blocked = archiveBlockReason({ status: t.status, archived: t.archivedAt !== null, activeWorkOrders: t.activeWorkOrders });
    if (blocked) throw new ActionError(blocked);

    await tx.tender.update({ where: { id }, data: { archivedAt: now, archivedById: admin.id } });
    await recordAudit(
      {
        actorId: admin.id,
        action: "TENDER_ARCHIVED",
        entityType: "Tender",
        entityId: id,
        summary: `Archived tender ${t.referenceNumber} — ${t.title}`,
        metadata: { status: t.status },
      },
      tx,
    );
    return { referenceNumber: t.referenceNumber };
  });
}

export async function restoreTender(admin: TenderAdminActor, id: string) {
  return db.$transaction(async (tx) => {
    await lockTender(tx, id);
    const t = await readFacts(tx, id);
    if (t.archivedAt === null) throw new ActionError("This tender is not archived.");

    await tx.tender.update({ where: { id }, data: { archivedAt: null, archivedById: null, updatedById: admin.id } });
    await recordAudit(
      {
        actorId: admin.id,
        action: "TENDER_RESTORED",
        entityType: "Tender",
        entityId: id,
        summary: `Restored archived tender ${t.referenceNumber} — ${t.title}`,
        metadata: { status: t.status },
      },
      tx,
    );
    return { referenceNumber: t.referenceNumber };
  });
}

/**
 * Permanently delete a tender that never reached vendors. Its documents are
 * removed with it (rows cascade; files are cleaned up after commit). The
 * existing audit entries stay, and a TENDER_DELETED entry records a snapshot.
 */
export async function deleteTender(admin: TenderAdminActor, id: string) {
  const result = await db.$transaction(async (tx) => {
    await lockTender(tx, id);
    const t = await readFacts(tx, id);
    const blocked = deleteBlockReason({
      status: t.status,
      everPublished: t.publishedAt !== null,
      bids: t._count.bids,
      invitations: t._count.invitations,
      hasAward: t.award !== null,
      workOrders: t._count.workOrders,
    });
    if (blocked) throw new ActionError(blocked);

    const documents = await tx.tenderDocument.findMany({
      where: { tenderId: id },
      select: { storageKey: true, originalName: true },
    });
    await tx.tender.delete({ where: { id } });
    await recordAudit(
      {
        actorId: admin.id,
        action: "TENDER_DELETED",
        entityType: "Tender",
        entityId: id,
        summary: `Deleted ${t.status === "CANCELLED" ? "cancelled" : "draft"} tender ${t.referenceNumber} — ${t.title}`,
        metadata: {
          referenceNumber: t.referenceNumber,
          title: t.title,
          status: t.status,
          documents: documents.map((d) => d.originalName),
        },
      },
      tx,
    );
    return { referenceNumber: t.referenceNumber, storageKeys: documents.map((d) => d.storageKey) };
  });

  for (const key of result.storageKeys) {
    await storage.delete(key).catch((error) => console.error("[tenders] file cleanup failed", error));
  }
  return { referenceNumber: result.referenceNumber };
}
