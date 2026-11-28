import "server-only";

import { randomUUID } from "node:crypto";

import type { Prisma, WorkOrderStatus } from "@/generated/prisma/client";
import { addDaysToDateString, parseLocalDate, pktDateString } from "@/lib/datetime";
import { db } from "@/lib/db";
import { serverEnv } from "@/lib/env";
import { formatPKR } from "@/lib/money";
import type {
  CompletionInput,
  CreateWorkOrderInput,
  ProgressUpdateInput,
  VendorRatingInput,
} from "@/lib/validations/work-order";
import { CANCELLABLE_WORK_STATUSES, MAX_FILES_PER_UPDATE } from "@/lib/work-orders";
import { recordAudit } from "@/server/audit";
import { validateUpload, type ValidatedFile } from "@/server/documents/file-validation";
import { ActionError, isUniqueViolation } from "@/server/errors";
import { activeAdminIds, createNotifications } from "@/server/notifications/core";
import { storage } from "@/server/storage";

/*
 * Work order workflow (Phase 3). Framework-free so it can be tested directly;
 * Server Actions and Route Handlers authorise the caller first and pass the
 * verified identity in. Vendor ownership is always taken from that identity.
 *
 *   ISSUED ──accept──▶ ACCEPTED ──progress──▶ IN_PROGRESS ──complete──▶ COMPLETION_SUBMITTED
 *     │                    └────────complete──────────────────────────────▲        │
 *     └─decline─▶ DECLINED                       IN_PROGRESS ◀──reject───────────┤
 *                                                                 COMPLETED ◀──verify─┘
 *   Admin may cancel ISSUED / ACCEPTED / IN_PROGRESS / COMPLETION_SUBMITTED.
 */

type Tx = Prisma.TransactionClient;
export type AdminActor = { id: string };
export type VendorActor = { userId: string; vendorProfileId: string };

const NOT_FOUND = "Work order not found.";

async function dbNow(tx: Tx): Promise<Date> {
  const [{ now }] = await tx.$queryRaw<{ now: Date }[]>`SELECT (now() AT TIME ZONE 'UTC') AS now`;
  return now;
}

/** Lock a work order row for the rest of the transaction. */
async function lockWorkOrder(tx: Tx, id: string): Promise<void> {
  await tx.$queryRaw`SELECT 1 FROM "WorkOrder" WHERE "id" = ${id} FOR UPDATE`;
}

/** Conditional status change; fails if someone else changed the status first. */
async function transition(
  tx: Tx,
  id: string,
  from: readonly WorkOrderStatus[],
  data: Prisma.WorkOrderUncheckedUpdateManyInput,
  message: string,
) {
  const updated = await tx.workOrder.updateMany({ where: { id, status: { in: [...from] } }, data });
  if (updated.count !== 1) throw new ActionError(message);
}

/** The caller's own work order; vendor id comes from the session, never input. */
async function ownWorkOrder(tx: Tx, vendor: VendorActor, id: string) {
  const [profile] = await tx.$queryRaw<{ status: string; isActive: boolean; businessName: string }[]>`
    SELECT v."status"::text AS status, u."isActive", v."businessName"
    FROM "VendorProfile" v JOIN "User" u ON u."id" = v."userId"
    WHERE v."id" = ${vendor.vendorProfileId} AND v."userId" = ${vendor.userId}`;
  if (!profile || !profile.isActive || profile.status !== "APPROVED") {
    throw new ActionError("Only approved vendors can manage work orders.");
  }
  await lockWorkOrder(tx, id);
  const wo = await tx.workOrder.findFirst({
    where: { id, vendorId: vendor.vendorProfileId },
    select: { id: true, status: true, workOrderNumber: true, tenderReference: true, createdAt: true },
  });
  if (!wo) throw new ActionError(NOT_FOUND);
  return { ...wo, businessName: profile.businessName };
}

async function nextWorkOrderNumber(tx: Tx, now: Date): Promise<string> {
  const year = pktDateString(now).slice(0, 4);
  const prefix = `WO-${year}-`;
  const count = await tx.workOrder.count({ where: { workOrderNumber: { startsWith: prefix } } });
  return `${prefix}${String(count + 1).padStart(3, "0")}`;
}

/* ------------------------------------------------------------------------ */
/* Admin: create                                                             */
/* ------------------------------------------------------------------------ */

/**
 * Issue a work order for an awarded tender. Price, specifications, quantity
 * and delivery terms are copied from the tender and the exact awarded bid
 * version — they are never taken from input.
 */
export async function createWorkOrder(admin: AdminActor, tenderId: string, values: CreateWorkOrderInput) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await db.$transaction(async (tx) => {
        const now = await dbNow(tx);
        await tx.$queryRaw`SELECT 1 FROM "Tender" WHERE "id" = ${tenderId} FOR UPDATE`;
        const tender = await tx.tender.findUnique({
          where: { id: tenderId },
          select: {
            status: true,
            archivedAt: true,
            title: true,
            referenceNumber: true,
            specifications: true,
            quantity: true,
            unit: true,
            deliveryLocation: true,
            award: {
              select: {
                id: true,
                workOrder: { select: { id: true } },
                vendor: { select: { id: true, businessName: true, status: true, userId: true } },
                bidVersion: {
                  select: {
                    id: true,
                    totalPrice: true,
                    materialDescription: true,
                    brandSpecification: true,
                    deliveryDays: true,
                  },
                },
              },
            },
          },
        });
        if (!tender) throw new ActionError("Tender not found.");
        if (tender.archivedAt) throw new ActionError("Restore this tender from the archive before issuing a work order.");
        if (tender.status !== "AWARDED" || !tender.award) {
          throw new ActionError("A work order can only be created for an awarded tender.");
        }
        const award = tender.award;
        if (award.workOrder) throw new ActionError("A work order already exists for this award.");
        if (award.vendor.status !== "APPROVED") {
          throw new ActionError(`${award.vendor.businessName} is not an approved vendor, so a work order cannot be issued.`);
        }

        const today = pktDateString(now);
        if (values.requiredCompletionDate < today) {
          throw new ActionError("The required completion date cannot be in the past.", {
            requiredCompletionDate: ["Choose today or a later date."],
          });
        }

        const workOrderNumber = await nextWorkOrderNumber(tx, now);
        const wo = await tx.workOrder.create({
          data: {
            workOrderNumber,
            awardId: award.id,
            tenderId,
            vendorId: award.vendor.id,
            bidVersionId: award.bidVersion.id,
            tenderReference: tender.referenceNumber,
            tenderTitle: tender.title,
            awardedPrice: award.bidVersion.totalPrice,
            materialSpecification: award.bidVersion.materialDescription,
            brandSpecification: award.bidVersion.brandSpecification,
            tenderSpecifications: tender.specifications,
            quantity: tender.quantity,
            unit: tender.unit,
            deliveryLocation: tender.deliveryLocation,
            deliveryDays: award.bidVersion.deliveryDays,
            requiredCompletionDate: parseLocalDate(values.requiredCompletionDate),
            workInstructions: values.workInstructions,
            adminNotes: values.adminNotes || null,
            createdById: admin.id,
            createdAt: now,
          },
          select: { id: true, workOrderNumber: true },
        });

        await recordAudit(
          {
            actorId: admin.id,
            action: "WORK_ORDER_CREATED",
            entityType: "WorkOrder",
            entityId: wo.id,
            summary: `Issued work order ${wo.workOrderNumber} to ${award.vendor.businessName} for tender ${tender.referenceNumber} (${formatPKR(award.bidVersion.totalPrice.toFixed(2))})`,
            metadata: { tenderId, awardId: award.id, bidVersionId: award.bidVersion.id },
          },
          tx,
        );
        await createNotifications(tx, [
          {
            userId: award.vendor.userId,
            type: "WORK_ORDER_ISSUED",
            title: "Work order issued",
            body: `Work order ${wo.workOrderNumber} for ${tender.referenceNumber} — ${tender.title} is ready. Please review and accept or decline it.`,
            href: `/vendor/work-orders/${wo.id}`,
          },
        ]);
        return wo;
      });
    } catch (error) {
      // Rare race on the sequential number: retry with the next number.
      if (isUniqueViolation(error, "workOrderNumber") && attempt < 2) continue;
      if (isUniqueViolation(error, "awardId")) throw new ActionError("A work order already exists for this award.");
      throw error;
    }
  }
  throw new ActionError("Could not allocate a work order number. Please try again.");
}

/** Suggested completion date: today (PKT) + agreed delivery days. */
export function suggestedCompletionDate(deliveryDays: number, now: Date = new Date()): string {
  return addDaysToDateString(pktDateString(now), deliveryDays);
}

/* ------------------------------------------------------------------------ */
/* Vendor: accept / decline                                                  */
/* ------------------------------------------------------------------------ */

export async function respondToWorkOrder(
  vendor: VendorActor,
  id: string,
  response: { accept: true } | { accept: false; reason: string },
) {
  await db.$transaction(async (tx) => {
    const wo = await ownWorkOrder(tx, vendor, id);
    const now = await dbNow(tx);
    if (wo.status === "CANCELLED") throw new ActionError("This work order has been cancelled.");
    if (wo.status !== "ISSUED") throw new ActionError("This work order has already been responded to.");

    if (response.accept) {
      await transition(tx, id, ["ISSUED"], { status: "ACCEPTED", acceptedAt: now }, "This work order has already been responded to.");
    } else {
      await transition(
        tx,
        id,
        ["ISSUED"],
        { status: "DECLINED", declinedAt: now, declineReason: response.reason },
        "This work order has already been responded to.",
      );
    }
    await recordAudit(
      {
        actorId: vendor.userId,
        action: response.accept ? "WORK_ORDER_ACCEPTED" : "WORK_ORDER_DECLINED",
        entityType: "WorkOrder",
        entityId: id,
        summary: `${wo.businessName} ${response.accept ? "accepted" : "declined"} work order ${wo.workOrderNumber}`,
        metadata: response.accept ? {} : { reason: response.reason },
      },
      tx,
    );
    const admins = await activeAdminIds(tx);
    await createNotifications(
      tx,
      admins.map((userId) => ({
        userId,
        type: "WORK_ORDER_RESPONSE" as const,
        title: response.accept ? "Work order accepted" : "Work order declined",
        body: response.accept
          ? `${wo.businessName} accepted work order ${wo.workOrderNumber}.`
          : `${wo.businessName} declined work order ${wo.workOrderNumber}: ${response.reason}`,
        href: `/admin/work-orders/${id}`,
      })),
    );
  });
}

/* ------------------------------------------------------------------------ */
/* Vendor: progress and completion (with optional attachments)              */
/* ------------------------------------------------------------------------ */

export type WorkUpdateSubmission =
  | { kind: "PROGRESS"; values: ProgressUpdateInput }
  | { kind: "COMPLETION"; values: CompletionInput };

/** Validate every file (type, size, magic bytes) before anything is stored. */
export async function validateAttachments(files: File[]): Promise<ValidatedFile[]> {
  if (files.length > MAX_FILES_PER_UPDATE) {
    throw new ActionError(`Attach at most ${MAX_FILES_PER_UPDATE} files per update.`);
  }
  const out: ValidatedFile[] = [];
  for (const file of files) {
    const result = await validateUpload(file, serverEnv.MAX_UPLOAD_BYTES);
    if (!result.ok) throw new ActionError(`“${file.name}”: ${result.error}`);
    out.push(result.file);
  }
  return out;
}

export async function submitWorkUpdate(vendor: VendorActor, id: string, submission: WorkUpdateSubmission, files: ValidatedFile[]) {
  if (files.length > MAX_FILES_PER_UPDATE) throw new ActionError(`Attach at most ${MAX_FILES_PER_UPDATE} files per update.`);

  // Store first (outside the transaction); remove again if the transaction fails.
  const stored = files.map((f) => ({ file: f, key: `work-orders/${id.toLowerCase()}/${randomUUID()}.${f.extension}` }));
  for (const s of stored) await storage.put(s.key, s.file.bytes, s.file.mimeType);

  try {
    return await db.$transaction(async (tx) => {
      const wo = await ownWorkOrder(tx, vendor, id);
      const now = await dbNow(tx);
      const today = pktDateString(now);
      if (wo.status !== "ACCEPTED" && wo.status !== "IN_PROGRESS") {
        throw new ActionError(
          wo.status === "ISSUED"
            ? "Please accept the work order before reporting progress."
            : "Progress can no longer be reported for this work order.",
        );
      }

      let update;
      if (submission.kind === "PROGRESS") {
        const v = submission.values;
        if (v.estimatedCompletionDate && v.estimatedCompletionDate < today) {
          throw new ActionError("The estimated completion date cannot be in the past.", {
            estimatedCompletionDate: ["Choose today or a later date."],
          });
        }
        const percent = Number(v.progressPercent);
        update = await tx.workProgressUpdate.create({
          data: {
            workOrderId: id,
            kind: "PROGRESS",
            progressPercent: percent,
            description: v.description,
            estimatedCompletionDate: v.estimatedCompletionDate ? parseLocalDate(v.estimatedCompletionDate) : null,
            submittedById: vendor.userId,
            createdAt: now,
          },
          select: { id: true },
        });
        await transition(
          tx,
          id,
          ["ACCEPTED", "IN_PROGRESS"],
          {
            status: "IN_PROGRESS",
            progressPercent: percent,
            ...(v.estimatedCompletionDate ? { estimatedCompletionDate: parseLocalDate(v.estimatedCompletionDate) } : {}),
          },
          "This work order has changed. Please refresh.",
        );
      } else {
        const v = submission.values;
        if (v.completionDate > today) {
          throw new ActionError("The completion date cannot be in the future.", { completionDate: ["Choose today or an earlier date."] });
        }
        if (v.completionDate < pktDateString(wo.createdAt)) {
          throw new ActionError("The completion date cannot be before the work order was issued.", {
            completionDate: ["Choose a date on or after the issue date."],
          });
        }
        update = await tx.workProgressUpdate.create({
          data: {
            workOrderId: id,
            kind: "COMPLETION",
            progressPercent: 100,
            description: v.completionNotes,
            completionDate: parseLocalDate(v.completionDate),
            submittedById: vendor.userId,
            createdAt: now,
          },
          select: { id: true },
        });
        await transition(
          tx,
          id,
          ["ACCEPTED", "IN_PROGRESS"],
          {
            status: "COMPLETION_SUBMITTED",
            progressPercent: 100,
            completionSubmittedAt: now,
            completionDate: parseLocalDate(v.completionDate),
            completionNotes: v.completionNotes,
          },
          "This work order has changed. Please refresh.",
        );
      }

      if (stored.length) {
        await tx.workOrderDocument.createMany({
          data: stored.map((s) => ({
            workOrderId: id,
            updateId: update.id,
            originalName: s.file.originalName,
            storageKey: s.key,
            mimeType: s.file.mimeType,
            sizeBytes: s.file.bytes.byteLength,
            uploadedById: vendor.userId,
            createdAt: now,
          })),
        });
      }

      const completion = submission.kind === "COMPLETION";
      await recordAudit(
        {
          actorId: vendor.userId,
          action: completion ? "WORK_COMPLETION_SUBMITTED" : "WORK_PROGRESS_UPDATED",
          entityType: "WorkOrder",
          entityId: id,
          summary: completion
            ? `${wo.businessName} submitted completion of work order ${wo.workOrderNumber}`
            : `${wo.businessName} reported ${submission.values.progressPercent}% progress on work order ${wo.workOrderNumber}`,
          metadata: { updateId: update.id, attachments: stored.length },
        },
        tx,
      );
      const admins = await activeAdminIds(tx);
      await createNotifications(
        tx,
        admins.map((userId) => ({
          userId,
          type: (completion ? "COMPLETION_SUBMITTED" : "WORK_PROGRESS") as "COMPLETION_SUBMITTED" | "WORK_PROGRESS",
          title: completion ? "Completion submitted for review" : "Work progress updated",
          body: completion
            ? `${wo.businessName} submitted work order ${wo.workOrderNumber} as completed. Please verify it.`
            : `${wo.businessName} reported ${submission.values.progressPercent}% progress on ${wo.workOrderNumber}.`,
          href: `/admin/work-orders/${id}`,
        })),
      );
      return { updateId: update.id };
    });
  } catch (error) {
    for (const s of stored) await storage.delete(s.key).catch(() => undefined);
    throw error;
  }
}

/* ------------------------------------------------------------------------ */
/* Admin: verify / reject completion, cancel, rate                           */
/* ------------------------------------------------------------------------ */

async function adminWorkOrder(tx: Tx, id: string) {
  await lockWorkOrder(tx, id);
  const wo = await tx.workOrder.findUnique({
    where: { id },
    select: { id: true, status: true, workOrderNumber: true, tenderReference: true, vendor: { select: { id: true, businessName: true, userId: true } } },
  });
  if (!wo) throw new ActionError(NOT_FOUND);
  return wo;
}

export async function verifyCompletion(admin: AdminActor, id: string) {
  await db.$transaction(async (tx) => {
    const wo = await adminWorkOrder(tx, id);
    const now = await dbNow(tx);
    if (wo.status !== "COMPLETION_SUBMITTED") throw new ActionError("Only submitted completions can be verified.");
    await transition(
      tx,
      id,
      ["COMPLETION_SUBMITTED"],
      { status: "COMPLETED", completedAt: now, verifiedById: admin.id },
      "This work order has changed. Please refresh.",
    );
    await recordAudit(
      { actorId: admin.id, action: "WORK_COMPLETION_VERIFIED", entityType: "WorkOrder", entityId: id, summary: `Verified completion of work order ${wo.workOrderNumber} (${wo.vendor.businessName})` },
      tx,
    );
    await createNotifications(tx, [
      {
        userId: wo.vendor.userId,
        type: "COMPLETION_ACCEPTED",
        title: "Completion verified",
        body: `The procurement office verified work order ${wo.workOrderNumber} as completed. Thank you.`,
        href: `/vendor/work-orders/${id}`,
      },
    ]);
  });
}

export async function rejectCompletion(admin: AdminActor, id: string, reason: string) {
  await db.$transaction(async (tx) => {
    const wo = await adminWorkOrder(tx, id);
    const now = await dbNow(tx);
    if (wo.status !== "COMPLETION_SUBMITTED") throw new ActionError("Only submitted completions can be rejected.");
    // Progress returns to the last reported progress before the completion claim.
    const lastProgress = await tx.workProgressUpdate.findFirst({
      where: { workOrderId: id, kind: "PROGRESS" },
      orderBy: { createdAt: "desc" },
      select: { progressPercent: true },
    });
    await transition(
      tx,
      id,
      ["COMPLETION_SUBMITTED"],
      { status: "IN_PROGRESS", completionRejectedAt: now, completionRejectionReason: reason, completionSubmittedAt: null, completionDate: null, completionNotes: null, progressPercent: lastProgress?.progressPercent ?? 0 },
      "This work order has changed. Please refresh.",
    );
    await recordAudit(
      { actorId: admin.id, action: "WORK_COMPLETION_REJECTED", entityType: "WorkOrder", entityId: id, summary: `Returned work order ${wo.workOrderNumber} to in progress (${wo.vendor.businessName})`, metadata: { reason } },
      tx,
    );
    await createNotifications(tx, [
      {
        userId: wo.vendor.userId,
        type: "COMPLETION_REJECTED",
        title: "Completion not accepted",
        body: `Work order ${wo.workOrderNumber} was returned to in progress: ${reason}`,
        href: `/vendor/work-orders/${id}`,
      },
    ]);
  });
}

export async function cancelWorkOrder(admin: AdminActor, id: string, reason: string) {
  await db.$transaction(async (tx) => {
    const wo = await adminWorkOrder(tx, id);
    const now = await dbNow(tx);
    if (!(CANCELLABLE_WORK_STATUSES as readonly string[]).includes(wo.status)) {
      throw new ActionError("This work order can no longer be cancelled.");
    }
    await transition(tx, id, CANCELLABLE_WORK_STATUSES, { status: "CANCELLED", cancelledAt: now, cancellationReason: reason }, "This work order can no longer be cancelled.");
    await recordAudit(
      { actorId: admin.id, action: "WORK_ORDER_CANCELLED", entityType: "WorkOrder", entityId: id, summary: `Cancelled work order ${wo.workOrderNumber} (${wo.vendor.businessName})`, metadata: { reason } },
      tx,
    );
    await createNotifications(tx, [
      {
        userId: wo.vendor.userId,
        type: "WORK_ORDER_CANCELLED",
        title: "Work order cancelled",
        body: `Work order ${wo.workOrderNumber} has been cancelled by the procurement office: ${reason}`,
        href: `/vendor/work-orders/${id}`,
      },
    ]);
  });
}

/** One rating per completed work order (unique + append-only in the database). */
export async function rateVendor(admin: AdminActor, id: string, values: VendorRatingInput) {
  try {
    await db.$transaction(async (tx) => {
      const wo = await adminWorkOrder(tx, id);
      if (wo.status !== "COMPLETED") throw new ActionError("Vendors can only be rated after the work is verified as completed.");
      await tx.vendorRating.create({
        data: {
          workOrderId: id,
          vendorId: wo.vendor.id,
          qualityScore: values.qualityScore,
          timelinessScore: values.timelinessScore,
          communicationScore: values.communicationScore,
          comment: values.comment || null,
          ratedById: admin.id,
        },
      });
      await recordAudit(
        {
          actorId: admin.id,
          action: "VENDOR_RATED",
          entityType: "WorkOrder",
          entityId: id,
          summary: `Rated ${wo.vendor.businessName} for work order ${wo.workOrderNumber}`,
          metadata: { vendorId: wo.vendor.id, quality: values.qualityScore, timeliness: values.timelinessScore, communication: values.communicationScore },
        },
        tx,
      );
      if (serverEnv.VENDOR_RATINGS_VISIBLE) {
        await createNotifications(tx, [
          {
            userId: wo.vendor.userId,
            type: "RATING_RECEIVED",
            title: "You received a rating",
            body: `The procurement office rated your work on ${wo.workOrderNumber}.`,
            href: `/vendor/work-orders/${id}`,
          },
        ]);
      }
    });
  } catch (error) {
    if (isUniqueViolation(error, "workOrderId")) throw new ActionError("This work order has already been rated.");
    throw error;
  }
}
