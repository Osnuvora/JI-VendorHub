import "server-only";

import { Prisma } from "@/generated/prisma/client";
import type { TenderStatusValue } from "@/lib/constants";
import { parseLocalDate, parseLocalDateTime, toLocalDateTimeInput } from "@/lib/datetime";
import { db } from "@/lib/db";
import { CONFIRM_CRITICAL_KEY, CRITICAL_TENDER_FIELDS, editBlockReason, TENDER_FIELD_LABEL } from "@/lib/tender-lifecycle";
import { getPublishIssues } from "@/lib/tender-rules";
import type { TenderFormInput } from "@/lib/validations/tender";
import { recordAudit } from "@/server/audit";
import { ActionError, isUniqueViolation } from "@/server/errors";
import { bidderVendorUsers, createNotifications } from "@/server/notifications/core";

/*
 * Editing a tender. Framework-free so it can be tested directly; callers MUST
 * authorise as ADMIN first (see actions.ts).
 *
 * - Drafts: every field can change.
 * - Published tenders, while bidding is open: everything except the reference
 *   number and publication date. When sealed bids already exist, changing a
 *   critical term (category, specifications, quantity, unit, deadline) needs
 *   explicit confirmation, and bidders are told the terms changed so they can
 *   revise. Bids and bid versions are never touched.
 * - Cancelled, archived, closed and awarded tenders cannot be edited.
 * The tender row is locked FOR UPDATE and all checks run against the stored
 * row and the database clock inside the transaction.
 */

type Tx = Prisma.TransactionClient;
export type TenderEditor = { id: string };

type Stored = {
  title: string;
  referenceNumber: string;
  description: string;
  categoryId: string;
  specifications: string;
  quantity: Prisma.Decimal;
  unit: string;
  deliveryLocation: string;
  requiredDeliveryDate: Date | null;
  publicationDate: Date | null;
  bidDeadline: Date | null;
  additionalInstructions: string | null;
};

type Field = keyof Stored;
const LONG_TEXT: Field[] = ["description", "specifications", "additionalInstructions"];

function toData(v: TenderFormInput): Stored {
  return {
    title: v.title,
    referenceNumber: v.referenceNumber,
    description: v.description,
    categoryId: v.categoryId,
    specifications: v.specifications,
    quantity: new Prisma.Decimal(v.quantity),
    unit: v.unit,
    deliveryLocation: v.deliveryLocation,
    requiredDeliveryDate: v.requiredDeliveryDate ? parseLocalDate(v.requiredDeliveryDate) : null,
    publicationDate: v.publicationDate ? parseLocalDateTime(v.publicationDate) : null,
    bidDeadline: v.bidDeadline ? parseLocalDateTime(v.bidDeadline) : null,
    additionalInstructions: v.additionalInstructions || null,
  };
}

function same(a: Stored[Field], b: Stored[Field]): boolean {
  if (a instanceof Date || b instanceof Date) {
    return (a instanceof Date ? a.getTime() : null) === (b instanceof Date ? b.getTime() : null);
  }
  if (a instanceof Prisma.Decimal || b instanceof Prisma.Decimal) {
    return a !== null && b !== null && new Prisma.Decimal(a as Prisma.Decimal).equals(b as Prisma.Decimal);
  }
  return a === b;
}

const auditValue = (v: Stored[Field]) =>
  v === null ? null : v instanceof Date ? v.toISOString() : v instanceof Prisma.Decimal ? v.toString() : v;

export type EditTenderOptions = {
  /** Admin confirmed changing critical terms of a tender that has bids. */
  confirmCriticalChange?: boolean;
  /** Extra work in the same transaction after a successful update (e.g. publish a draft). */
  afterUpdate?: (tx: Tx) => Promise<void>;
};

export type EditTenderResult = {
  status: TenderStatusValue;
  changedFields: string[];
  notifiedBidders: number;
};

export async function editTender(
  admin: TenderEditor,
  id: string,
  values: TenderFormInput,
  options: EditTenderOptions = {},
): Promise<EditTenderResult> {
  try {
    return await db.$transaction(async (tx) => {
      const [lock] = await tx.$queryRaw<{ now: Date }[]>`
        SELECT (now() AT TIME ZONE 'UTC') AS now FROM "Tender" WHERE "id" = ${id} FOR UPDATE`;
      if (!lock) throw new ActionError("Tender not found.");
      const now = lock.now;

      const t = await tx.tender.findUniqueOrThrow({
        where: { id },
        select: {
          status: true,
          archivedAt: true,
          title: true,
          referenceNumber: true,
          description: true,
          categoryId: true,
          specifications: true,
          quantity: true,
          unit: true,
          deliveryLocation: true,
          requiredDeliveryDate: true,
          publicationDate: true,
          bidDeadline: true,
          additionalInstructions: true,
          _count: { select: { bids: { where: { versionCount: { gt: 0 } } } } },
        },
      });
      const status = t.status as TenderStatusValue;
      const blocked = editBlockReason({
        status,
        archived: t.archivedAt !== null,
        deadlinePassed: t.bidDeadline !== null && t.bidDeadline <= now,
      });
      if (blocked) throw new ActionError(blocked);

      const next = toData(values);
      const published = status === "PUBLISHED";

      if (published) {
        // Identity and publication are fixed once vendors have seen the tender.
        if (next.referenceNumber !== t.referenceNumber) {
          throw new ActionError("The reference number cannot change after publication.", {
            referenceNumber: ["Locked after publication."],
          });
        }
        if (values.publicationDate !== toLocalDateTimeInput(t.publicationDate)) {
          throw new ActionError("The publication date cannot change after publication.", {
            publicationDate: ["Locked after publication."],
          });
        }
        next.publicationDate = t.publicationDate;
        // An open tender must stay publishable: future deadline, delivery date set.
        const issues = getPublishIssues(next, now);
        if (issues.length > 0) {
          throw new ActionError(issues.join(" "), {
            ...(issues.some((i) => /deadline/i.test(i)) ? { bidDeadline: [issues.find((i) => /deadline/i.test(i))!] } : {}),
            ...(issues.some((i) => /delivery date/i.test(i)) ? { requiredDeliveryDate: [issues.find((i) => /delivery date/i.test(i))!] } : {}),
          });
        }
      }

      if (next.categoryId !== t.categoryId) {
        const category = await tx.serviceCategory.findUnique({ where: { id: next.categoryId }, select: { isActive: true } });
        if (!category?.isActive) {
          throw new ActionError("Please choose an active service category.", { categoryId: ["This category is not available."] });
        }
      }

      const changed = (Object.keys(next) as Field[]).filter((f) => !same(t[f], next[f]));
      const critical = changed.filter((f) => (CRITICAL_TENDER_FIELDS as readonly string[]).includes(f));
      const bidCount = t._count.bids;

      if (published && bidCount > 0 && critical.length > 0 && !options.confirmCriticalChange) {
        throw new ActionError(
          `Vendors have already submitted sealed bids. Changing ${critical.map((f) => TENDER_FIELD_LABEL[f].toLowerCase()).join(", ")} affects what they bid on. Confirm to save; bidders will be notified so they can revise their bids.`,
          { [CONFIRM_CRITICAL_KEY]: critical.map((f) => TENDER_FIELD_LABEL[f]) },
        );
      }

      let notifiedBidders = 0;
      if (changed.length > 0) {
        const updated = await tx.tender.updateMany({
          // Status is re-checked here and never written by an edit.
          where: { id, status: t.status, archivedAt: null },
          data: { ...next, updatedById: admin.id },
        });
        if (updated.count !== 1) throw new ActionError("This tender was changed by someone else. Please refresh.");

        // Names (not just ids) for a readable category change in the audit trail.
        const categoryNames =
          changed.includes("categoryId")
            ? Object.fromEntries(
                (await tx.serviceCategory.findMany({ where: { id: { in: [t.categoryId, next.categoryId] } }, select: { id: true, name: true } })).map((c) => [c.id, c.name]),
              )
            : {};
        const changes = Object.fromEntries(
          changed
            .filter((f) => !LONG_TEXT.includes(f))
            .map((f) =>
              f === "categoryId"
                ? [f, { from: categoryNames[t.categoryId] ?? t.categoryId, to: categoryNames[next.categoryId] ?? next.categoryId }]
                : [f, { from: auditValue(t[f]), to: auditValue(next[f]) }],
            ),
        );

        await recordAudit(
          {
            actorId: admin.id,
            action: "TENDER_UPDATED",
            entityType: "Tender",
            entityId: id,
            summary: `Updated ${published ? "published" : "draft"} tender ${next.referenceNumber}: ${changed.map((f) => TENDER_FIELD_LABEL[f]).join(", ")}`,
            // Tender fields only — never bid prices, bidders or bid contents.
            metadata: {
              status,
              changedFields: changed,
              changes,
              criticalFields: critical,
              ...(published && critical.length > 0 && bidCount > 0 ? { bidsExisted: true, confirmed: true } : {}),
            },
          },
          tx,
        );

        if (published && critical.length > 0 && bidCount > 0) {
          const bidders = await bidderVendorUsers(tx, id);
          const stamp = now.getTime();
          await createNotifications(
            tx,
            bidders.map((v) => ({
              userId: v.userId,
              type: "TENDER_AMENDED" as const,
              title: "Tender terms updated",
              body: `${next.referenceNumber} — ${next.title} was updated (${critical.map((f) => TENDER_FIELD_LABEL[f].toLowerCase()).join(", ")}). Please review the tender and revise your bid before the deadline if needed.`,
              href: `/vendor/tenders/${id}`,
              dedupeKey: `amended:${id}:${stamp}:${v.userId}`,
            })),
          );
          notifiedBidders = bidders.length;
        }
      }

      await options.afterUpdate?.(tx);
      return { status, changedFields: changed, notifiedBidders };
    });
  } catch (error) {
    if (isUniqueViolation(error, "referenceNumber")) {
      throw new ActionError("Reference number already exists.", {
        referenceNumber: ["This reference number is already used by another tender."],
      });
    }
    throw error;
  }
}
