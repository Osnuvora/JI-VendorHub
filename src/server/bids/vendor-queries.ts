import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import { effectiveTenderStatus, vendorBidState, type VendorBidState, type VendorOutcome } from "@/lib/bidding";
import type { TenderStatusValue } from "@/lib/constants";
import { db } from "@/lib/db";

/*
 * Vendor-facing queries.
 *
 * ACCESS: every APPROVED vendor with an active account can see all published
 * tenders (invitations are no longer used). Eligibility is re-checked here
 * from the database, in addition to the page-level session checks.
 *
 * ANONYMITY RULES — enforced here, not in the UI:
 *  - `vendorProfileId` always comes from the verified session.
 *  - Bid data is only ever read for the caller's own vendor id
 *    (`bids: { where: { vendorId } }`).
 *  - Results are mapped into explicit DTOs; raw Prisma records are never
 *    returned. The award is reduced to a boolean outcome for the caller —
 *    the winning vendor, prices, other bids and evaluations never leave
 *    this module.
 */

/** The vendor may use tenders: profile APPROVED and user account active. */
async function isEligibleVendor(vendorProfileId: string): Promise<boolean> {
  const v = await db.vendorProfile.findFirst({
    where: { id: vendorProfileId, status: "APPROVED", user: { isActive: true } },
    select: { id: true },
  });
  return v !== null;
}

/**
 * Published at least once and past its publication date. Never drafts, never
 * cancelled tenders and never archived tenders — those are invisible to
 * vendors everywhere (lists, dashboard, detail URL), even to past bidders.
 */
function publishedTenderWhere(now: Date): Prisma.TenderWhereInput {
  return {
    status: { in: ["PUBLISHED", "CLOSED", "AWARDED"] },
    archivedAt: null,
    publishedAt: { not: null },
    OR: [{ publicationDate: null }, { publicationDate: { lte: now } }],
  };
}

export type VendorTenderListItemDTO = {
  tenderId: string;
  title: string;
  referenceNumber: string;
  categoryName: string;
  bidDeadline: Date | null;
  publishedAt: Date | null;
  tenderStatus: TenderStatusValue;
  bidState: VendorBidState;
  versionCount: number;
  lastSubmittedAt: Date | null;
};

function outcomeFor(award: { vendorId: string } | null, vendorProfileId: string): VendorOutcome {
  if (!award) return null;
  return award.vendorId === vendorProfileId ? "AWARDED" : "NOT_SELECTED";
}

/**
 * Tenders listed for a vendor: every tender open for bidding, plus closed or
 * awarded tenders on which the caller placed a bid (their own bid history).
 * Cancelled and archived tenders are never listed.
 * `now` should be the database clock (see src/server/clock.ts).
 */
export async function listVendorTenders(vendorProfileId: string, now: Date = new Date()): Promise<VendorTenderListItemDTO[]> {
  const [eligible, rows] = await Promise.all([
    isEligibleVendor(vendorProfileId),
    db.tender.findMany({
      where: {
        ...publishedTenderWhere(now),
        AND: [
          {
            OR: [
              { status: "PUBLISHED", bidDeadline: { gt: now } },
              { bids: { some: { vendorId: vendorProfileId } } },
            ],
          },
        ],
      },
      orderBy: { bidDeadline: "asc" },
      select: {
        id: true,
        title: true,
        referenceNumber: true,
        bidDeadline: true,
        publishedAt: true,
        status: true,
        category: { select: { name: true } },
        award: { select: { vendorId: true } },
        // Own bid only.
        bids: { where: { vendorId: vendorProfileId }, select: { versionCount: true, lastSubmittedAt: true } },
      },
    }),
  ]);
  if (!eligible) return [];

  return rows.map((t) => {
    const tenderStatus = effectiveTenderStatus(t.status, t.bidDeadline, now);
    const own = t.bids[0];
    const versionCount = own?.versionCount ?? 0;
    // Only bidders learn an outcome; others just see "closed".
    const outcome = versionCount > 0 ? outcomeFor(t.award, vendorProfileId) : null;
    return {
      tenderId: t.id,
      title: t.title,
      referenceNumber: t.referenceNumber,
      categoryName: t.category.name,
      bidDeadline: t.bidDeadline,
      publishedAt: t.publishedAt,
      tenderStatus,
      bidState: vendorBidState({ tenderStatus, versionCount, outcome }),
      versionCount,
      lastSubmittedAt: own?.lastSubmittedAt ?? null,
    };
  });
}

export type OwnBidVersionDTO = {
  versionNumber: number;
  totalPrice: string;
  materialDescription: string;
  brandSpecification: string | null;
  deliveryDays: number;
  priceValidityDays: number;
  notes: string | null;
  submittedAt: Date;
};

export type VendorTenderDetailDTO = {
  tenderId: string;
  title: string;
  referenceNumber: string;
  description: string;
  categoryName: string;
  specifications: string;
  quantity: string;
  unit: string;
  deliveryLocation: string;
  requiredDeliveryDate: Date | null;
  bidDeadline: Date | null;
  publishedAt: Date | null;
  additionalInstructions: string | null;
  tenderStatus: TenderStatusValue;
  cancellationReason: string | null;
  bidState: VendorBidState;
  biddingOpen: boolean;
  documents: { id: string; originalName: string; mimeType: string; sizeBytes: number; createdAt: Date }[];
  /** The caller's OWN bid only. */
  bid: { current: OwnBidVersionDTO | null; versions: OwnBidVersionDTO[]; firstSubmittedAt: Date } | null;
  /** When the caller was awarded: the award date. Never another vendor's details. */
  awardedAt: Date | null;
};

function toVersionDTO(v: {
  versionNumber: number;
  totalPrice: Prisma.Decimal;
  materialDescription: string;
  brandSpecification: string | null;
  deliveryDays: number;
  priceValidityDays: number;
  notes: string | null;
  submittedAt: Date;
}): OwnBidVersionDTO {
  return {
    versionNumber: v.versionNumber,
    totalPrice: v.totalPrice.toFixed(2),
    materialDescription: v.materialDescription,
    brandSpecification: v.brandSpecification,
    deliveryDays: v.deliveryDays,
    priceValidityDays: v.priceValidityDays,
    notes: v.notes,
    submittedAt: v.submittedAt,
  };
}

/**
 * The caller's view of one published tender, or null when it does not exist,
 * is a draft / not yet published, is cancelled or archived, or the caller is
 * not an eligible vendor.
 */
export async function getVendorTenderDetail(
  vendorProfileId: string,
  tenderId: string,
  now: Date = new Date(),
): Promise<VendorTenderDetailDTO | null> {
  const [eligible, t] = await Promise.all([
    isEligibleVendor(vendorProfileId),
    db.tender.findFirst({
      where: { ...publishedTenderWhere(now), id: tenderId },
      select: {
        id: true,
        title: true,
        referenceNumber: true,
        description: true,
        specifications: true,
        quantity: true,
        unit: true,
        deliveryLocation: true,
        requiredDeliveryDate: true,
        bidDeadline: true,
        publishedAt: true,
        additionalInstructions: true,
        status: true,
        cancellationReason: true,
        category: { select: { name: true } },
        documents: {
          orderBy: { createdAt: "asc" },
          select: { id: true, originalName: true, mimeType: true, sizeBytes: true, createdAt: true },
        },
        award: { select: { vendorId: true, awardedAt: true } },
        // Own bid only.
        bids: {
          where: { vendorId: vendorProfileId },
          select: {
            firstSubmittedAt: true,
            versionCount: true,
            currentVersionId: true,
            versions: {
              orderBy: { versionNumber: "desc" },
              select: {
                id: true,
                versionNumber: true,
                totalPrice: true,
                materialDescription: true,
                brandSpecification: true,
                deliveryDays: true,
                priceValidityDays: true,
                notes: true,
                submittedAt: true,
              },
            },
          },
        },
      },
    }),
  ]);
  if (!eligible || !t) return null;

  const ownBid = t.bids[0] ?? null;
  const tenderStatus = effectiveTenderStatus(t.status, t.bidDeadline, now);
  const versionCount = ownBid?.versionCount ?? 0;
  const outcome = versionCount > 0 ? outcomeFor(t.award, vendorProfileId) : null;
  const versions = ownBid?.versions.map(toVersionDTO) ?? [];
  const current = ownBid?.versions.find((v) => v.id === ownBid.currentVersionId);

  return {
    tenderId: t.id,
    title: t.title,
    referenceNumber: t.referenceNumber,
    description: t.description,
    categoryName: t.category.name,
    specifications: t.specifications,
    quantity: t.quantity.toString(),
    unit: t.unit,
    deliveryLocation: t.deliveryLocation,
    requiredDeliveryDate: t.requiredDeliveryDate,
    bidDeadline: t.bidDeadline,
    publishedAt: t.publishedAt,
    additionalInstructions: t.additionalInstructions,
    tenderStatus,
    cancellationReason: t.status === "CANCELLED" ? t.cancellationReason : null,
    bidState: vendorBidState({ tenderStatus, versionCount, outcome }),
    biddingOpen: tenderStatus === "PUBLISHED" && t.bidDeadline !== null && t.bidDeadline > now,
    // Documents of cancelled tenders are no longer downloadable.
    documents: t.status === "CANCELLED" ? [] : t.documents,
    bid: ownBid
      ? { current: current ? toVersionDTO(current) : null, versions, firstSubmittedAt: ownBid.firstSubmittedAt }
      : null,
    awardedAt: outcome === "AWARDED" ? (t.award?.awardedAt ?? null) : null,
  };
}

/** Counts for the vendor dashboard (open tenders + own bids only). */
export async function getVendorBiddingSummary(vendorProfileId: string, now: Date = new Date()) {
  const items = await listVendorTenders(vendorProfileId, now);
  const open = items.filter((i) => i.tenderStatus === "PUBLISHED");
  return {
    items,
    openCount: open.length,
    awaitingBid: open.filter((i) => i.versionCount === 0).length,
    submittedOpen: open.filter((i) => i.versionCount > 0).length,
    awarded: items.filter((i) => i.bidState === "AWARDED").length,
  };
}
