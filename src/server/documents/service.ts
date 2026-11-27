import "server-only";

import { randomUUID } from "node:crypto";

import type { SessionUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { serverEnv } from "@/lib/env";
import { MAX_DOCUMENTS_PER_TENDER } from "@/lib/uploads";
import { ActionError } from "@/server/action-utils";
import { recordAudit } from "@/server/audit";
import { validateUpload } from "@/server/documents/file-validation";
import { storage } from "@/server/storage";

export type UploadedDocument = {
  id: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
};

/** Admin-only (caller must authorise). Validates and stores one document. */
export async function uploadTenderDocument(
  admin: SessionUser,
  tenderId: string,
  file: File,
): Promise<UploadedDocument> {
  const tender = await db.tender.findUnique({
    where: { id: tenderId },
    select: { status: true, referenceNumber: true, _count: { select: { documents: true } } },
  });
  if (!tender) throw new ActionError("Tender not found.");
  if (tender.status !== "DRAFT" && tender.status !== "PUBLISHED") {
    throw new ActionError("Documents can only be added to draft or published tenders.");
  }
  if (tender._count.documents >= MAX_DOCUMENTS_PER_TENDER) {
    throw new ActionError(`A tender can have at most ${MAX_DOCUMENTS_PER_TENDER} documents.`);
  }

  const result = await validateUpload(file, serverEnv.MAX_UPLOAD_BYTES);
  if (!result.ok) throw new ActionError(result.error);
  const { bytes, extension, mimeType, originalName } = result.file;

  const storageKey = `tenders/${tenderId.toLowerCase()}/${randomUUID()}.${extension}`;
  await storage.put(storageKey, bytes, mimeType);

  try {
    return await db.$transaction(async (tx) => {
      const doc = await tx.tenderDocument.create({
        data: {
          tenderId,
          originalName,
          storageKey,
          mimeType,
          sizeBytes: bytes.byteLength,
          uploadedById: admin.id,
        },
        select: { id: true, originalName: true, mimeType: true, sizeBytes: true, createdAt: true },
      });
      await recordAudit(
        {
          actorId: admin.id,
          action: "TENDER_DOCUMENT_UPLOADED",
          entityType: "TenderDocument",
          entityId: doc.id,
          summary: `Uploaded “${originalName}” to tender ${tender.referenceNumber}`,
          metadata: { tenderId },
        },
        tx,
      );
      return { ...doc, createdAt: doc.createdAt.toISOString() };
    });
  } catch (error) {
    await storage.delete(storageKey).catch(() => undefined);
    throw error;
  }
}

/**
 * Resolve a document the given user may download, or null.
 * Admins: any document. Vendors: only APPROVED vendors holding a live
 * (non-withdrawn) invitation to the tender, and only while the tender is
 * published, closed or awarded and past its publication date.
 */
export async function findDownloadableDocument(user: SessionUser, documentId: string) {
  const doc = await db.tenderDocument.findUnique({
    where: { id: documentId },
    select: {
      originalName: true,
      mimeType: true,
      storageKey: true,
      tenderId: true,
      tender: { select: { status: true, publicationDate: true } },
    },
  });
  if (!doc) return null;
  if (user.role === "ADMIN") return doc;

  if (user.role !== "VENDOR" || user.vendorStatus !== "APPROVED" || !user.vendorProfileId) return null;
  const tenderVisible =
    (doc.tender.status === "PUBLISHED" || doc.tender.status === "CLOSED" || doc.tender.status === "AWARDED") &&
    (!doc.tender.publicationDate || doc.tender.publicationDate <= new Date());
  if (!tenderVisible) return null;
  const invitation = await db.tenderInvitation.findUnique({
    where: { tenderId_vendorId: { tenderId: doc.tenderId, vendorId: user.vendorProfileId } },
    select: { status: true },
  });
  return invitation && invitation.status !== "WITHDRAWN" ? doc : null;
}
