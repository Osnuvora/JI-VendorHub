import "server-only";

import type { Prisma, TenderStatus } from "@/generated/prisma/client";
import { PAGE_SIZE, TENDER_STATUSES } from "@/lib/constants";
import { db } from "@/lib/db";
import { ACTIVE_WORK_ORDER_STATUSES } from "@/lib/tender-lifecycle";

/* Admin tender queries. Callers MUST authorise as ADMIN first. */

/**
 * Admin tender list. Archived tenders appear only under status "ARCHIVED";
 * "All" and the status tabs show live (non-archived) tenders.
 */
export async function listTenders(params: { q?: string; status?: TenderStatus | "ARCHIVED"; page?: number }) {
  const page = params.page ?? 1;
  const search = params.q?.trim();

  const where: Prisma.TenderWhereInput = {
    ...(params.status === "ARCHIVED"
      ? { archivedAt: { not: null } }
      : { archivedAt: null, ...(params.status ? { status: params.status } : {}) }),
    ...(search
      ? {
          OR: [
            { title: { contains: search, mode: "insensitive" } },
            { referenceNumber: { contains: search, mode: "insensitive" } },
            { deliveryLocation: { contains: search, mode: "insensitive" } },
          ],
        }
      : {}),
  };

  const [rows, total, grouped, archivedCount] = await Promise.all([
    db.tender.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      select: {
        id: true,
        title: true,
        referenceNumber: true,
        status: true,
        bidDeadline: true,
        publicationDate: true,
        quantity: true,
        unit: true,
        createdAt: true,
        publishedAt: true,
        archivedAt: true,
        category: { select: { name: true } },
        award: { select: { id: true } },
        _count: {
          select: {
            documents: true,
            bids: true,
            invitations: true,
            workOrders: true,
          },
        },
        workOrders: { where: { status: { in: [...ACTIVE_WORK_ORDER_STATUSES] } }, select: { id: true } },
      },
    }),
    db.tender.count({ where }),
    db.tender.groupBy({ by: ["status"], where: { archivedAt: null }, _count: { _all: true } }),
    db.tender.count({ where: { archivedAt: { not: null } } }),
  ]);

  const statusCounts = Object.fromEntries(TENDER_STATUSES.map((s) => [s, 0])) as Record<TenderStatus, number>;
  for (const g of grouped) statusCounts[g.status] = g._count._all;

  return {
    rows: rows.map(({ workOrders, award, ...r }) => ({
      ...r,
      quantity: r.quantity.toString(),
      hasAward: award !== null,
      activeWorkOrders: workOrders.length,
    })),
    total,
    page,
    pageCount: Math.max(1, Math.ceil(total / PAGE_SIZE)),
    statusCounts,
    allCount: Object.values(statusCounts).reduce((a, b) => a + b, 0),
    archivedCount,
  };
}

const tenderDetailInclude = {
  category: { select: { id: true, name: true, isActive: true } },
  createdBy: { select: { name: true } },
  updatedBy: { select: { name: true } },
  archivedBy: { select: { name: true } },
  award: { select: { id: true } },
  _count: { select: { bids: true, invitations: true, workOrders: true } },
  workOrders: { where: { status: { in: [...ACTIVE_WORK_ORDER_STATUSES] } }, select: { id: true } },
  documents: {
    orderBy: { createdAt: "asc" },
    select: { id: true, originalName: true, mimeType: true, sizeBytes: true, createdAt: true },
  },
} satisfies Prisma.TenderInclude;

export async function getTenderForAdmin(id: string) {
  const tender = await db.tender.findUnique({ where: { id }, include: tenderDetailInclude });
  if (!tender) return null;
  const history = await db.auditLog.findMany({
    where: {
      OR: [
        { entityType: "Tender", entityId: id },
        { entityType: "TenderDocument", metadata: { path: ["tenderId"], equals: id } },
        { entityType: "Bid", metadata: { path: ["tenderId"], equals: id } },
      ],
    },
    orderBy: { createdAt: "desc" },
    take: 12,
    select: { id: true, action: true, summary: true, createdAt: true, actor: { select: { name: true } } },
  });
  return { ...tender, quantity: tender.quantity.toString(), history };
}

export type AdminTenderDetail = NonNullable<Awaited<ReturnType<typeof getTenderForAdmin>>>;

/** Suggest the next reference number, e.g. JI-DC-2026-007. */
export async function suggestReferenceNumber(now: Date = new Date()): Promise<string> {
  const year = new Intl.DateTimeFormat("en", { timeZone: "Asia/Karachi", year: "numeric" }).format(now);
  const prefix = `JI-DC-${year}-`;
  const count = await db.tender.count({ where: { referenceNumber: { startsWith: prefix } } });
  for (let n = count + 1; n < count + 50; n++) {
    const candidate = `${prefix}${String(n).padStart(3, "0")}`;
    const exists = await db.tender.findUnique({ where: { referenceNumber: candidate }, select: { id: true } });
    if (!exists) return candidate;
  }
  return `${prefix}${Date.now().toString(36).toUpperCase()}`;
}

// Vendor-facing tender queries live in src/server/bids/vendor-queries.ts (published tenders, own bids only).
