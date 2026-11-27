"use server";

import { refresh } from "next/cache";

import { assertAdmin } from "@/lib/auth/dal";
import { db } from "@/lib/db";
import { idField } from "@/lib/validations/common";
import { ActionError, parseInput, runAction } from "@/server/action-utils";
import { recordAudit } from "@/server/audit";
import { storage } from "@/server/storage";
import type { ActionResult } from "@/types";

/** Documents can be removed only while the tender is a draft. */
export async function deleteTenderDocumentAction(documentId: string): Promise<ActionResult> {
  return runAction(async () => {
    const admin = await assertAdmin();
    const id = parseInput(idField, documentId);

    const doc = await db.tenderDocument.findUnique({
      where: { id },
      select: {
        originalName: true,
        storageKey: true,
        tenderId: true,
        tender: { select: { status: true, referenceNumber: true } },
      },
    });
    if (!doc) throw new ActionError("Document not found.");
    if (doc.tender.status !== "DRAFT") {
      throw new ActionError("Documents of a published or cancelled tender cannot be removed.");
    }

    await db.$transaction(async (tx) => {
      await tx.tenderDocument.delete({ where: { id } });
      await recordAudit(
        {
          actorId: admin.id,
          action: "TENDER_DOCUMENT_DELETED",
          entityType: "TenderDocument",
          entityId: id,
          summary: `Removed “${doc.originalName}” from tender ${doc.tender.referenceNumber}`,
          metadata: { tenderId: doc.tenderId },
        },
        tx,
      );
    });
    await storage.delete(doc.storageKey).catch((error) => {
      console.error("[documents] file cleanup failed", error);
    });

    refresh();
    return { ok: true, message: "Document removed." };
  });
}
