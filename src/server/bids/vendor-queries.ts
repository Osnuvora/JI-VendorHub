import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import { effectiveTenderStatus, vendorBidState, type VendorBidState, type VendorOutcome } from "@/lib/bidding";
import type { InvitationStatusValue, TenderStatusValue } from "@/lib/constants";
import { db } from "@/lib/db";

/*
 * Vendor-facing queries.
 *
 * ANONYMITY RULES — enforced here, not in the UI:
 *  - `vendorProfileId` always comes from the verified session.
 *  - Queries only ever read the caller's own invitation and own bid.
 *  - Results are mapped into explicit DTOs; raw Prisma records are never
 *    returned. The award is reduced to a boolean outcome for the caller —
 *    the winning vendor, prices, other bids and evaluations never leave
 *    this module.
 */

/** Tender visible to this vendor: live invitation, approved vendor, published at least once. */
function invitedTenderWhere(vendorProfileId: string, now: Date): Prisma.TenderInvitationWhereInput {
  return {
    vendorId: vendorProfileId,
    status: { not: "WITHDRAWN" },
    vendor: { status: "APPROVED" },
    tender: {
      status: { in: ["PUBLISHED", "CLOSED", "AWARDED", "CANCELLED"] },
      publishedAt: { not: null },
      OR: [{ publicationDate: null }, { publicationDate: { lte: now } }],
    },
  };
}

export type VendorTenderListItemDTO = {
  tenderId: string;
  title: string;
  referenceNumber: string;
  categoryName: string;
  bidDeadline: Date | null;
  tenderStatus: TenderStatusValue;
  bidState: VendorBidState;
  versionCount: number;
  lastSubmittedAt: Date | null;
  invitedAt: Date;
};

function outcomeFor(award: { vendorId: string } | null, vendorProfileId: string): VendorOutcome {
  if (!award) return null;
  return award.vendorId === vendorProfileId ? "AWARDED" : "NOT_SELECTED";
}

/** `now` should be the database clock (see src/server/clock.ts). */
export async function listVendorInvitedTenders(vendorProfileId: string, now: Date = new Date()): Promise<VendorTenderListItemDTO[]> {
  const rows = await db.tenderInvitation.findMany({
    where: invitedTenderWhere(vendorProfileId, now),
    orderBy: { tender: { bidDeadline: "asc" } },
    select: {
      status: true,
      invitedAt: true,
      tender: {
        select: {
          id: true,
          title: true,
          referenceNumber: true,
          bidDeadline: true,
          status: true,
          category: { select: { name: true } },
          award: { select: { vendorId: true } },
        },
      },
      bid: { select: { versionCount: true, lastSubmittedAt: true } },
    },
  });

  return rows.map((r) => {
    const tenderStatus = effectiveTenderStatus(r.tender.status, r.tender.bidDeadline, now);
    const versionCount = r.bid?.versionCount ?? 0;
    // Only bidders learn an outcome; invited non-bidders just see "closed".
    const outcome = versionCount > 0 ? outcomeFor(r.tender.award, vendorProfileId) : null;
    return {
      tenderId: r.tender.id,
      title: r.tender.title,
      referenceNumber: r.tender.referenceNumber,
      categoryName: r.tender.category.name,
      bidDeadline: r.tender.bidDeadline,
      tenderStatus,
      bidState: vendorBidState({ tenderStatus, invitationStatus: r.status, versionCount, outcome }),
      versionCount,
      lastSubmittedAt: r.bid?.lastSubmittedAt ?? null,
      invitedAt: r.invitedAt,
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
  invitationStatus: InvitationStatusValue;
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
 * The caller's view of one invited tender, or null when they are not
 * (or no longer) entitled to it. Marks the invitation as VIEWED.
 */
export async function getVendorTenderDetail(
  vendorProfileId: string,
  tenderId: string,
  now: Date = new Date(),
): Promise<VendorTenderDetailDTO | null> {
  const invitation = await db.tenderInvitation.findFirst({
    where: { ...invitedTenderWhere(vendorProfileId, now), tenderId },
    select: {
      id: true,
      status: true,
      tender: {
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
        },
      },
      bid: {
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
  });
  if (!invitation) return null;

  let invitationStatus = invitation.status;
  if (invitationStatus === "INVITED") {
    await db.tenderInvitation.updateMany({
      where: { id: invitation.id, status: "INVITED" },
      data: { status: "VIEWED", viewedAt: now },
    });
    invitationStatus = "VIEWED";
  }

  const t = invitation.tender;
  const tenderStatus = effectiveTenderStatus(t.status, t.bidDeadline, now);
  const versionCount = invitation.bid?.versionCount ?? 0;
  const outcome = versionCount > 0 ? outcomeFor(t.award, vendorProfileId) : null;
  const versions = invitation.bid?.versions.map(toVersionDTO) ?? [];
  const current = invitation.bid?.versions.find((v) => v.id === invitation.bid?.currentVersionId);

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
    invitationStatus,
    bidState: vendorBidState({ tenderStatus, invitationStatus, versionCount, outcome }),
    biddingOpen: tenderStatus === "PUBLISHED" && t.bidDeadline !== null && t.bidDeadline > now,
    // Documents of cancelled tenders are no longer downloadable.
    documents: t.status === "CANCELLED" ? [] : t.documents,
    bid: invitation.bid
      ? { current: current ? toVersionDTO(current) : null, versions, firstSubmittedAt: invitation.bid.firstSubmittedAt }
      : null,
    awardedAt: outcome === "AWARDED" ? (t.award?.awardedAt ?? null) : null,
  };
}

/** Counts for the vendor dashboard (own invitations only). */
export async function getVendorBiddingSummary(vendorProfileId: string, now: Date = new Date()) {
  const items = await listVendorInvitedTenders(vendorProfileId, now);
  const open = items.filter((i) => i.tenderStatus === "PUBLISHED");
  return {
    items,
    openCount: open.length,
    awaitingBid: open.filter((i) => i.versionCount === 0).length,
    submittedOpen: open.filter((i) => i.versionCount > 0).length,
    awarded: items.filter((i) => i.bidState === "AWARDED").length,
  };
}
