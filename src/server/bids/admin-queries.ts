import "server-only";

import { Prisma, type VendorStatus } from "@/generated/prisma/client";
import { areBidsUnsealed, averageScore, effectiveTenderStatus } from "@/lib/bidding";
import { db } from "@/lib/db";
import type { ComparisonSort } from "@/lib/validations/bid";

/* Admin bid queries. Callers MUST authorise as ADMIN first. */

const tenderHeaderSelect = {
  id: true,
  title: true,
  referenceNumber: true,
  status: true,
  bidDeadline: true,
  closedAt: true,
  quantity: true,
  unit: true,
  category: { select: { id: true, name: true } },
  award: {
    select: {
      id: true,
      note: true,
      awardedAt: true,
      bidId: true,
      awardedBy: { select: { name: true } },
      vendor: { select: { id: true, businessName: true } },
      bidVersion: { select: { versionNumber: true, totalPrice: true, deliveryDays: true, priceValidityDays: true } },
      workOrder: { select: { id: true, workOrderNumber: true, status: true } },
    },
  },
} satisfies Prisma.TenderSelect;

export async function getTenderBiddingHeader(tenderId: string, now: Date = new Date()) {
  const tender = await db.tender.findUnique({ where: { id: tenderId }, select: tenderHeaderSelect });
  if (!tender) return null;
  const status = effectiveTenderStatus(tender.status, tender.bidDeadline, now);
  return {
    ...tender,
    quantity: tender.quantity.toString(),
    effectiveStatus: status,
    unsealed: areBidsUnsealed(status, tender.closedAt ?? (status === "CLOSED" ? now : null)),
    award: tender.award
      ? {
          ...tender.award,
          bidVersion: { ...tender.award.bidVersion, totalPrice: tender.award.bidVersion.totalPrice.toFixed(2) },
        }
      : null,
  };
}

export type TenderBiddingHeader = NonNullable<Awaited<ReturnType<typeof getTenderBiddingHeader>>>;

/**
 * Participation summary — safe before the deadline (no bid content).
 * `eligible` = approved vendors with an active account (all may bid).
 */
export async function getParticipationSummary(tenderId: string) {
  const [eligible, submitted] = await Promise.all([
    db.vendorProfile.count({ where: { status: "APPROVED", user: { isActive: true } } }),
    db.bid.count({ where: { tenderId, versionCount: { gt: 0 } } }),
  ]);
  return { eligible, submitted };
}

/** Who has bid so far — identities and timing only, never bid content (sealed). */
export async function listTenderBidders(tenderId: string) {
  return db.bid.findMany({
    where: { tenderId, versionCount: { gt: 0 } },
    orderBy: { firstSubmittedAt: "asc" },
    select: {
      id: true,
      versionCount: true,
      firstSubmittedAt: true,
      lastSubmittedAt: true,
      vendor: { select: { id: true, businessName: true, city: true, status: true } },
    },
  });
}

export type ComparisonRow = {
  bidId: string;
  vendor: { id: string; businessName: string; city: string; status: VendorStatus };
  versionCount: number;
  firstSubmittedAt: Date;
  lastSubmittedAt: Date;
  totalPrice: string;
  unitPrice: string;
  materialDescription: string;
  brandSpecification: string | null;
  deliveryDays: number;
  priceValidityDays: number;
  notes: string | null;
  evaluation: { priceScore: number; qualityScore: number; deliveryScore: number; performanceScore: number | null; average: string | null } | null;
  isLowest: boolean;
  isAwarded: boolean;
};

/**
 * Bid comparison. Returns null while bids are sealed (before the deadline),
 * so prices cannot leak through the admin interface before closure.
 */
export async function getBidComparison(tenderId: string, sort: ComparisonSort, now?: Date): Promise<ComparisonRow[] | null> {
  const header = await getTenderBiddingHeader(tenderId, now);
  if (!header || !header.unsealed) return null;

  const bids = await db.bid.findMany({
    where: { tenderId, currentVersionId: { not: null } },
    select: {
      id: true,
      versionCount: true,
      firstSubmittedAt: true,
      lastSubmittedAt: true,
      vendor: { select: { id: true, businessName: true, city: true, status: true } },
      currentVersion: {
        select: {
          totalPrice: true,
          materialDescription: true,
          brandSpecification: true,
          deliveryDays: true,
          priceValidityDays: true,
          notes: true,
        },
      },
      evaluation: { select: { priceScore: true, qualityScore: true, deliveryScore: true, performanceScore: true } },
    },
  });

  const quantity = new Prisma.Decimal(header.quantity);
  const withVersion = bids.filter((b) => b.currentVersion !== null);
  const lowest = withVersion.reduce<Prisma.Decimal | null>((min, b) => {
    const p = b.currentVersion!.totalPrice;
    return min === null || p.lessThan(min) ? p : min;
  }, null);

  const rows: (ComparisonRow & { _price: Prisma.Decimal })[] = withVersion.map((b) => {
    const v = b.currentVersion!;
    const e = b.evaluation;
    return {
      _price: v.totalPrice,
      bidId: b.id,
      vendor: b.vendor,
      versionCount: b.versionCount,
      firstSubmittedAt: b.firstSubmittedAt,
      lastSubmittedAt: b.lastSubmittedAt,
      totalPrice: v.totalPrice.toFixed(2),
      unitPrice: quantity.isZero() ? "0.00" : v.totalPrice.dividedBy(quantity).toDecimalPlaces(2).toFixed(2),
      materialDescription: v.materialDescription,
      brandSpecification: v.brandSpecification,
      deliveryDays: v.deliveryDays,
      priceValidityDays: v.priceValidityDays,
      notes: v.notes,
      evaluation: e
        ? { ...e, average: averageScore([e.priceScore, e.qualityScore, e.deliveryScore, e.performanceScore]) }
        : null,
      isLowest: lowest !== null && v.totalPrice.equals(lowest),
      isAwarded: header.award?.bidId === b.id,
    };
  });

  const key = sort.sort ?? "price";
  const dir = sort.dir === "desc" ? -1 : 1;
  rows.sort((a, b) => {
    let c = 0;
    if (key === "price") c = a._price.comparedTo(b._price);
    else if (key === "delivery") c = a.deliveryDays - b.deliveryDays;
    else if (key === "validity") c = a.priceValidityDays - b.priceValidityDays;
    else if (key === "score") c = Number(a.evaluation?.average ?? 0) - Number(b.evaluation?.average ?? 0);
    return c * dir || a._price.comparedTo(b._price);
  });

  return rows.map((r) => {
    const { _price, ...row } = r;
    void _price;
    return row;
  });
}

/** Full bid record with version history. Null while sealed. */
export async function getBidForAdmin(tenderId: string, bidId: string, now?: Date) {
  const header = await getTenderBiddingHeader(tenderId, now);
  if (!header) return null;
  if (!header.unsealed) return { header, bid: null };

  const bid = await db.bid.findFirst({
    where: { id: bidId, tenderId },
    select: {
      id: true,
      versionCount: true,
      currentVersionId: true,
      firstSubmittedAt: true,
      lastSubmittedAt: true,
      vendor: {
        select: {
          id: true,
          businessName: true,
          contactPerson: true,
          phone: true,
          city: true,
          status: true,
          user: { select: { email: true } },
        },
      },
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
          submittedBy: { select: { name: true } },
        },
      },
      evaluation: {
        select: {
          priceScore: true,
          qualityScore: true,
          deliveryScore: true,
          performanceScore: true,
          notes: true,
          updatedAt: true,
          evaluatedBy: { select: { name: true } },
        },
      },
    },
  });
  if (!bid) return { header, bid: null };

  return {
    header,
    bid: {
      ...bid,
      versions: bid.versions.map((v) => ({ ...v, totalPrice: v.totalPrice.toFixed(2) })),
    },
  };
}

export type AdminBidDetail = NonNullable<NonNullable<Awaited<ReturnType<typeof getBidForAdmin>>>["bid"]>;
