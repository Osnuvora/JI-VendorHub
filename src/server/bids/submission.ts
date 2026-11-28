import "server-only";

import { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import type { BidFormValues } from "@/lib/validations/bid";
import { ActionError, isUniqueViolation } from "@/server/errors";
import { recordAudit } from "@/server/audit";
import { activeAdminIds, createNotifications } from "@/server/notifications/core";

export const DEADLINE_PASSED_MESSAGE = "The bid submission deadline has passed. Bids are no longer accepted.";

export type BidSubmitter = { userId: string; vendorProfileId: string };
export type SubmissionResult = { versionNumber: number; submittedAt: Date; revised: boolean };

function isDeadlineTriggerError(error: unknown): boolean {
  return error instanceof Error && error.message.includes("Bidding is closed for this tender");
}

/**
 * Submit or revise the caller's own sealed bid.
 *
 * - The vendor id comes from the verified session, never from input.
 * - The deadline is compared with the DATABASE clock inside the transaction;
 *   the client clock and any client-sent deadline are ignored.
 *   `now() AT TIME ZONE 'UTC'` is used because DateTime columns are stored as
 *   UTC TIMESTAMP(3) and the pg driver adapter ignores the offset of a
 *   timestamptz value — this keeps the comparison correct whatever the
 *   database session time zone is.
 * - Any APPROVED vendor with an active account may bid on a PUBLISHED tender
 *   whose publication date has been reached and whose deadline has not
 *   passed. Invitations are no longer required (legacy rows are ignored).
 * - Locks serialise concurrent requests: the tender row is locked FOR SHARE
 *   (so cancellation/closure waits for us) and a transaction-scoped advisory
 *   lock on (tender, vendor) makes two submissions from the same vendor queue
 *   up. The unique (tenderId, vendorId) and (bidId, versionNumber)
 *   constraints are final safety nets.
 * - Each submission inserts a new immutable BidVersion; a database trigger
 *   rejects UPDATE/DELETE of versions and INSERTs after the deadline.
 */
export async function submitBid(submitter: BidSubmitter, tenderId: string, values: BidFormValues): Promise<SubmissionResult> {
  try {
    return await db.$transaction(async (tx) => {
      const [tender] = await tx.$queryRaw<
        { status: string; bidDeadline: Date | null; publicationDate: Date | null; archived: boolean; referenceNumber: string; title: string; now: Date }[]
      >`SELECT "status"::text AS status, "bidDeadline", "publicationDate", ("archivedAt" IS NOT NULL) AS archived, "referenceNumber", "title", (now() AT TIME ZONE 'UTC') AS now
        FROM "Tender" WHERE "id" = ${tenderId} FOR SHARE`;

      // Same message for "missing" and "not yet published" to avoid leaking existence.
      const notAvailable = new ActionError("This tender is not available to your account.");
      if (!tender) throw notAvailable;

      const [vendor] = await tx.$queryRaw<{ status: string; isActive: boolean; businessName: string }[]>`
        SELECT v."status"::text AS status, u."isActive", v."businessName"
        FROM "VendorProfile" v JOIN "User" u ON u."id" = v."userId"
        WHERE v."id" = ${submitter.vendorProfileId} AND v."userId" = ${submitter.userId}
        FOR SHARE OF v`;
      if (!vendor || !vendor.isActive || vendor.status !== "APPROVED") {
        throw new ActionError("Only approved vendors can submit bids.");
      }

      // Drafts are never visible; scheduled tenders only after their publication date.
      if (tender.status === "DRAFT" || tender.archived) throw notAvailable;
      if (tender.publicationDate && tender.publicationDate > tender.now) throw notAvailable;

      // Serialise this vendor's submissions for this tender (released at commit).
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${tenderId}), hashtext(${submitter.vendorProfileId}))`;

      if (tender.status === "CANCELLED") throw new ActionError("This tender has been cancelled. Bids are no longer accepted.");
      if (tender.status !== "PUBLISHED" || !tender.bidDeadline || tender.now >= tender.bidDeadline) {
        throw new ActionError(DEADLINE_PASSED_MESSAGE);
      }

      const now = tender.now;
      let bid = await tx.bid.findUnique({
        where: { tenderId_vendorId: { tenderId, vendorId: submitter.vendorProfileId } },
        select: { id: true, versionCount: true },
      });
      if (!bid) {
        bid = await tx.bid.create({
          data: {
            tenderId,
            vendorId: submitter.vendorProfileId,
            firstSubmittedAt: now,
            lastSubmittedAt: now,
          },
          select: { id: true, versionCount: true },
        });
      }

      const versionNumber = bid.versionCount + 1;
      const version = await tx.bidVersion.create({
        data: {
          bidId: bid.id,
          versionNumber,
          totalPrice: new Prisma.Decimal(values.totalPrice),
          materialDescription: values.materialDescription,
          brandSpecification: values.brandSpecification || null,
          deliveryDays: Number(values.deliveryDays),
          priceValidityDays: Number(values.priceValidityDays),
          notes: values.notes || null,
          submittedById: submitter.userId,
          submittedAt: now,
        },
        select: { id: true },
      });

      // Optimistic guard on versionCount in addition to the row lock.
      const moved = await tx.bid.updateMany({
        where: { id: bid.id, versionCount: bid.versionCount },
        data: { currentVersionId: version.id, versionCount: versionNumber, lastSubmittedAt: now },
      });
      if (moved.count !== 1) throw new ActionError("Another submission was processed at the same time. Please refresh.");


      const revised = versionNumber > 1;
      await recordAudit(
        {
          actorId: submitter.userId,
          action: revised ? "BID_REVISED" : "BID_SUBMITTED",
          entityType: "Bid",
          entityId: bid.id,
          // No price in the audit summary: bids stay sealed until closure.
          summary: `${vendor.businessName} ${revised ? `revised their bid (version ${versionNumber})` : "submitted a bid"} for tender ${tender.referenceNumber}`,
          metadata: { tenderId, versionNumber, bidVersionId: version.id },
        },
        tx,
      );

      const admins = await activeAdminIds(tx);
      await createNotifications(tx, [
        {
          userId: submitter.userId,
          type: revised ? "BID_REVISED" : "BID_SUBMITTED",
          title: revised ? "Bid updated" : "Bid received",
          body: revised
            ? `Version ${versionNumber} of your bid for ${tender.referenceNumber} was received. Only the latest version is evaluated.`
            : `Your sealed bid for ${tender.referenceNumber} — ${tender.title} was received.`,
          href: `/vendor/tenders/${tenderId}`,
        },
        ...admins.map((userId) => ({
          userId,
          type: (revised ? "BID_REVISED" : "BID_SUBMITTED") as "BID_REVISED" | "BID_SUBMITTED",
          title: revised ? "Bid revised" : "New bid submitted",
          body: `${vendor.businessName} ${revised ? `revised their bid (version ${versionNumber})` : "submitted a sealed bid"} for ${tender.referenceNumber}.`,
          href: `/admin/tenders/${tenderId}/bids`,
        })),
      ]);

      return { versionNumber, submittedAt: now, revised };
    });
  } catch (error) {
    if (isDeadlineTriggerError(error)) throw new ActionError(DEADLINE_PASSED_MESSAGE);
    if (isUniqueViolation(error)) {
      throw new ActionError("Another submission was processed at the same time. Please refresh and check your bid.");
    }
    throw error;
  }
}
