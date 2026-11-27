"use server";

import { refresh } from "next/cache";

import { assertAdmin } from "@/lib/auth/dal";
import { db } from "@/lib/db";
import { formatPKR } from "@/lib/money";
import {
  awardTenderSchema,
  bidEvaluationSchema,
  type AwardTenderInput,
  type BidEvaluationInput,
} from "@/lib/validations/bid";
import { idField } from "@/lib/validations/common";
import { ActionError, isUniqueViolation, parseInput, runAction } from "@/server/action-utils";
import { recordAudit } from "@/server/audit";
import { createNotifications, invitedVendorUsers } from "@/server/notifications/core";
import { ensureDueTendersClosed } from "@/server/tenders/closure";
import type { ActionResult } from "@/types";

/** Record or update the admin evaluation of a bid. Only after closure, before award. */
export async function saveBidEvaluationAction(bidId: string, input: BidEvaluationInput): Promise<ActionResult> {
  return runAction(async () => {
    const admin = await assertAdmin();
    const id = parseInput(idField, bidId);
    const values = parseInput(bidEvaluationSchema, input);
    await ensureDueTendersClosed();

    await db.$transaction(async (tx) => {
      const bid = await tx.bid.findUnique({
        where: { id },
        select: {
          tenderId: true,
          currentVersionId: true,
          vendor: { select: { businessName: true } },
          tender: { select: { status: true, referenceNumber: true } },
        },
      });
      if (!bid || !bid.currentVersionId) throw new ActionError("Bid not found.");
      if (bid.tender.status !== "CLOSED") {
        throw new ActionError(
          bid.tender.status === "PUBLISHED"
            ? "Bids can only be evaluated after the submission deadline."
            : "Evaluations are locked for this tender.",
        );
      }
      const data = {
        priceScore: values.priceScore,
        qualityScore: values.qualityScore,
        deliveryScore: values.deliveryScore,
        performanceScore: values.performanceScore,
        notes: values.notes || null,
        evaluatedById: admin.id,
      };
      await tx.bidEvaluation.upsert({ where: { bidId: id }, create: { bidId: id, ...data }, update: data });
      await recordAudit(
        {
          actorId: admin.id,
          action: "BID_EVALUATED",
          entityType: "Bid",
          entityId: id,
          summary: `Evaluated the bid of ${bid.vendor.businessName} for tender ${bid.tender.referenceNumber}`,
          metadata: {
            tenderId: bid.tenderId,
            priceScore: values.priceScore,
            qualityScore: values.qualityScore,
            deliveryScore: values.deliveryScore,
            performanceScore: values.performanceScore,
          },
        },
        tx,
      );
    });

    refresh();
    return { ok: true, message: "Evaluation saved." };
  });
}

/**
 * Award a closed tender to one bid (its current version). The unique
 * constraint on TenderAward.tenderId plus the conditional status update
 * make a second award impossible, even under concurrent requests.
 */
export async function awardTenderAction(tenderId: string, input: AwardTenderInput): Promise<ActionResult> {
  return runAction(async () => {
    const admin = await assertAdmin();
    const id = parseInput(idField, tenderId);
    const { bidId, note } = parseInput(awardTenderSchema, input);
    await ensureDueTendersClosed();

    try {
      await db.$transaction(async (tx) => {
        const [tender] = await tx.$queryRaw<{ status: string; referenceNumber: string; title: string; now: Date }[]>`
          SELECT "status"::text AS status, "referenceNumber", "title", (now() AT TIME ZONE 'UTC') AS now
          FROM "Tender" WHERE "id" = ${id} FOR UPDATE`;
        if (!tender) throw new ActionError("Tender not found.");
        if (tender.status === "AWARDED") throw new ActionError("This tender has already been awarded.");
        if (tender.status === "CANCELLED") throw new ActionError("A cancelled tender cannot be awarded.");
        if (tender.status !== "CLOSED") throw new ActionError("A tender can only be awarded after its bid deadline has passed.");

        const bid = await tx.bid.findFirst({
          where: { id: bidId, tenderId: id },
          select: {
            id: true,
            currentVersionId: true,
            vendor: { select: { id: true, businessName: true, status: true } },
            currentVersion: { select: { versionNumber: true, totalPrice: true } },
          },
        });
        if (!bid || !bid.currentVersionId || !bid.currentVersion) throw new ActionError("Bid not found for this tender.");
        if (bid.vendor.status !== "APPROVED") {
          throw new ActionError(`${bid.vendor.businessName} is no longer an approved vendor and cannot be awarded.`);
        }

        await tx.tenderAward.create({
          data: {
            tenderId: id,
            bidId: bid.id,
            bidVersionId: bid.currentVersionId,
            vendorId: bid.vendor.id,
            note,
            awardedById: admin.id,
            awardedAt: tender.now,
          },
        });
        const updated = await tx.tender.updateMany({
          where: { id, status: "CLOSED" },
          data: { status: "AWARDED", updatedById: admin.id },
        });
        if (updated.count !== 1) throw new ActionError("This tender has changed. Please refresh.");

        await recordAudit(
          {
            actorId: admin.id,
            action: "TENDER_AWARDED",
            entityType: "Tender",
            entityId: id,
            summary: `Awarded tender ${tender.referenceNumber} to ${bid.vendor.businessName} (${formatPKR(bid.currentVersion.totalPrice.toFixed(2))})`,
            metadata: {
              bidId: bid.id,
              bidVersionId: bid.currentVersionId,
              versionNumber: bid.currentVersion.versionNumber,
              vendorId: bid.vendor.id,
              note,
            },
          },
          tx,
        );

        // Outcome notifications — no competing names or prices.
        const bidders = new Set(
          (await tx.bid.findMany({ where: { tenderId: id, versionCount: { gt: 0 } }, select: { vendorId: true } })).map((b) => b.vendorId),
        );
        const invited = await invitedVendorUsers(tx, id);
        const label = `${tender.referenceNumber} — ${tender.title}`;
        await createNotifications(
          tx,
          invited.map((v) => {
            const href = `/vendor/tenders/${id}`;
            const dedupeKey = `award:${id}:${v.userId}`;
            if (v.vendorId === bid.vendor.id) {
              return { userId: v.userId, type: "AWARDED" as const, title: "Congratulations — tender awarded", body: `Your bid for ${label} has been selected. The procurement office will contact you with next steps.`, href, dedupeKey };
            }
            if (bidders.has(v.vendorId)) {
              return { userId: v.userId, type: "NOT_SELECTED" as const, title: "Tender outcome", body: `Thank you for bidding on ${label}. Your bid was not selected on this occasion.`, href, dedupeKey };
            }
            return { userId: v.userId, type: "TENDER_CONCLUDED" as const, title: "Tender concluded", body: `The procurement process for ${label} has been concluded.`, href, dedupeKey };
          }),
        );
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw new ActionError("This tender has already been awarded.");
      throw error;
    }

    refresh();
    return { ok: true, message: "Tender awarded. Invited vendors have been notified." };
  });
}
