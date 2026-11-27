"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";

import type { Prisma } from "@/generated/prisma/client";
import { assertAdmin } from "@/lib/auth/dal";
import { parseLocalDate, parseLocalDateTime } from "@/lib/datetime";
import { db } from "@/lib/db";
import { getPublishIssues } from "@/lib/tender-rules";
import { idField } from "@/lib/validations/common";
import {
  cancelTenderSchema,
  tenderFormSchema,
  tenderSubmitIntentSchema,
  type TenderFormInput,
  type TenderSubmitIntent,
} from "@/lib/validations/tender";
import { ActionError, isUniqueViolation, parseInput, runAction } from "@/server/action-utils";
import { recordAudit } from "@/server/audit";
import { createNotifications, invitedVendorUsers } from "@/server/notifications/core";
import type { ActionResult } from "@/types";

type Tx = Prisma.TransactionClient;

function toTenderData(v: TenderFormInput) {
  return {
    title: v.title,
    referenceNumber: v.referenceNumber,
    description: v.description,
    categoryId: v.categoryId,
    specifications: v.specifications,
    quantity: v.quantity,
    unit: v.unit,
    deliveryLocation: v.deliveryLocation,
    requiredDeliveryDate: v.requiredDeliveryDate ? parseLocalDate(v.requiredDeliveryDate) : null,
    publicationDate: v.publicationDate ? parseLocalDateTime(v.publicationDate) : null,
    bidDeadline: v.bidDeadline ? parseLocalDateTime(v.bidDeadline) : null,
    additionalInstructions: v.additionalInstructions || null,
  };
}

const DUPLICATE_REF = {
  referenceNumber: ["This reference number is already used by another tender."],
};

async function assertCategoryUsable(categoryId: string, allowInactiveId?: string) {
  const category = await db.serviceCategory.findUnique({
    where: { id: categoryId },
    select: { isActive: true },
  });
  if (!category || (!category.isActive && categoryId !== allowInactiveId)) {
    throw new ActionError("Please choose an active service category.", {
      categoryId: ["This category is not available."],
    });
  }
}

/** Publish inside a transaction; validates the rules against stored values. */
async function publishInTx(tx: Tx, tenderId: string, actorId: string) {
  const tender = await tx.tender.findUniqueOrThrow({
    where: { id: tenderId },
    select: {
      status: true,
      title: true,
      referenceNumber: true,
      requiredDeliveryDate: true,
      publicationDate: true,
      bidDeadline: true,
    },
  });
  if (tender.status !== "DRAFT") throw new ActionError("Only draft tenders can be published.");

  const issues = getPublishIssues(tender);
  if (issues.length > 0) {
    throw new ActionError(`This tender cannot be published yet: ${issues.join(" ")}`);
  }

  const now = new Date();
  const updated = await tx.tender.updateMany({
    where: { id: tenderId, status: "DRAFT" },
    data: {
      status: "PUBLISHED",
      publishedAt: now,
      publicationDate: tender.publicationDate ?? now,
      updatedById: actorId,
    },
  });
  if (updated.count === 0) throw new ActionError("This tender was changed by someone else. Please refresh.");

  await recordAudit(
    {
      actorId,
      action: "TENDER_PUBLISHED",
      entityType: "Tender",
      entityId: tenderId,
      summary: `Published tender ${tender.referenceNumber} — ${tender.title}`,
    },
    tx,
  );
}

export async function createTenderAction(
  input: TenderFormInput,
  intent: TenderSubmitIntent,
): Promise<ActionResult> {
  return runAction(async () => {
    const admin = await assertAdmin();
    const values = parseInput(tenderFormSchema, input);
    const mode = parseInput(tenderSubmitIntentSchema, intent);
    await assertCategoryUsable(values.categoryId);

    let tenderId: string;
    try {
      tenderId = await db.$transaction(async (tx) => {
        const tender = await tx.tender.create({
          data: { ...toTenderData(values), status: "DRAFT", createdById: admin.id },
          select: { id: true, referenceNumber: true, title: true },
        });
        await recordAudit(
          {
            actorId: admin.id,
            action: "TENDER_CREATED",
            entityType: "Tender",
            entityId: tender.id,
            summary: `Created tender ${tender.referenceNumber} — ${tender.title}`,
          },
          tx,
        );
        if (mode === "publish") await publishInTx(tx, tender.id, admin.id);
        return tender.id;
      });
    } catch (error) {
      if (isUniqueViolation(error, "referenceNumber")) {
        throw new ActionError("Reference number already exists.", DUPLICATE_REF);
      }
      throw error;
    }

    redirect(`/admin/tenders/${tenderId}?saved=${mode === "publish" ? "published" : "draft"}`);
  });
}

export async function updateTenderAction(
  tenderId: string,
  input: TenderFormInput,
  intent: TenderSubmitIntent,
): Promise<ActionResult> {
  return runAction(async () => {
    const admin = await assertAdmin();
    const id = parseInput(idField, tenderId);
    const values = parseInput(tenderFormSchema, input);
    const mode = parseInput(tenderSubmitIntentSchema, intent);

    const existing = await db.tender.findUnique({ where: { id }, select: { status: true, categoryId: true } });
    if (!existing) throw new ActionError("Tender not found.");
    if (existing.status !== "DRAFT") throw new ActionError("Only draft tenders can be edited.");
    await assertCategoryUsable(values.categoryId, existing.categoryId);

    try {
      await db.$transaction(async (tx) => {
        const updated = await tx.tender.updateMany({
          where: { id, status: "DRAFT" },
          data: { ...toTenderData(values), updatedById: admin.id },
        });
        if (updated.count === 0) throw new ActionError("Only draft tenders can be edited.");
        await recordAudit(
          {
            actorId: admin.id,
            action: "TENDER_UPDATED",
            entityType: "Tender",
            entityId: id,
            summary: `Updated draft tender ${values.referenceNumber}`,
          },
          tx,
        );
        if (mode === "publish") await publishInTx(tx, id, admin.id);
      });
    } catch (error) {
      if (isUniqueViolation(error, "referenceNumber")) {
        throw new ActionError("Reference number already exists.", DUPLICATE_REF);
      }
      throw error;
    }

    redirect(`/admin/tenders/${id}?saved=${mode === "publish" ? "published" : "draft"}`);
  });
}

export async function publishTenderAction(tenderId: string): Promise<ActionResult> {
  return runAction(async () => {
    const admin = await assertAdmin();
    const id = parseInput(idField, tenderId);
    await db.$transaction((tx) => publishInTx(tx, id, admin.id));
    refresh();
    return { ok: true, message: "Tender published. Invite vendors so they can view it and bid." };
  });
}

export async function cancelTenderAction(tenderId: string, input: { reason: string }): Promise<ActionResult> {
  return runAction(async () => {
    const admin = await assertAdmin();
    const id = parseInput(idField, tenderId);
    const { reason } = parseInput(cancelTenderSchema, input);

    await db.$transaction(async (tx) => {
      const updated = await tx.tender.updateMany({
        // Awarded tenders are final; drafts, open and closed tenders can be cancelled.
        where: { id, status: { in: ["DRAFT", "PUBLISHED", "CLOSED"] } },
        data: {
          status: "CANCELLED",
          cancelledAt: new Date(),
          cancellationReason: reason,
          updatedById: admin.id,
        },
      });
      if (updated.count === 0) throw new ActionError("This tender can no longer be cancelled.");
      const tender = await tx.tender.findUniqueOrThrow({
        where: { id },
        select: { referenceNumber: true, title: true },
      });
      await recordAudit(
        {
          actorId: admin.id,
          action: "TENDER_CANCELLED",
          entityType: "Tender",
          entityId: id,
          summary: `Cancelled tender ${tender.referenceNumber} — ${tender.title}`,
          metadata: { reason },
        },
        tx,
      );
      const vendors = await invitedVendorUsers(tx, id);
      await createNotifications(
        tx,
        vendors.map((v) => ({
          userId: v.userId,
          type: "TENDER_CANCELLED" as const,
          title: "Tender cancelled",
          body: `${tender.referenceNumber} — ${tender.title} has been cancelled by the procurement office.`,
          href: `/vendor/tenders/${id}`,
          dedupeKey: `cancelled:${id}:${v.userId}`,
        })),
      );
    });

    refresh();
    return { ok: true, message: "Tender cancelled." };
  });
}
