import "server-only";

import type { Prisma, WorkOrderStatus } from "@/generated/prisma/client";
import { PAGE_SIZE, WORK_ORDER_STATUSES, type WorkOrderStatusValue } from "@/lib/constants";
import { db } from "@/lib/db";
import { serverEnv } from "@/lib/env";

/* ======================================================================== */
/* Admin queries — callers MUST authorise as ADMIN first.                    */
/* ======================================================================== */

export async function listWorkOrders(params: { q?: string; status?: WorkOrderStatus; page?: number }) {
  const page = params.page ?? 1;
  const search = params.q?.trim();
  const where: Prisma.WorkOrderWhereInput = {
    ...(params.status ? { status: params.status } : {}),
    ...(search
      ? {
          OR: [
            { workOrderNumber: { contains: search, mode: "insensitive" } },
            { tenderReference: { contains: search, mode: "insensitive" } },
            { tenderTitle: { contains: search, mode: "insensitive" } },
            { vendor: { businessName: { contains: search, mode: "insensitive" } } },
          ],
        }
      : {}),
  };
  const [rows, total, grouped] = await Promise.all([
    db.workOrder.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      select: {
        id: true,
        workOrderNumber: true,
        tenderReference: true,
        tenderTitle: true,
        status: true,
        awardedPrice: true,
        requiredCompletionDate: true,
        progressPercent: true,
        createdAt: true,
        vendor: { select: { businessName: true } },
      },
    }),
    db.workOrder.count({ where }),
    db.workOrder.groupBy({ by: ["status"], _count: { _all: true } }),
  ]);
  const statusCounts = Object.fromEntries(WORK_ORDER_STATUSES.map((s) => [s, 0])) as Record<WorkOrderStatus, number>;
  for (const g of grouped) statusCounts[g.status] = g._count._all;
  return {
    rows: rows.map((r) => ({ ...r, awardedPrice: r.awardedPrice.toFixed(2) })),
    total,
    page,
    pageCount: Math.max(1, Math.ceil(total / PAGE_SIZE)),
    statusCounts,
    allCount: Object.values(statusCounts).reduce((a, b) => a + b, 0),
  };
}

export async function getWorkOrderCounts() {
  const grouped = await db.workOrder.groupBy({ by: ["status"], _count: { _all: true } });
  const c = (s: WorkOrderStatus) => grouped.find((g) => g.status === s)?._count._all ?? 0;
  return {
    active: c("ACCEPTED") + c("IN_PROGRESS"),
    awaitingAcceptance: c("ISSUED"),
    completionSubmitted: c("COMPLETION_SUBMITTED"),
    completed: c("COMPLETED"),
  };
}

const updateSelect = {
  id: true,
  kind: true,
  progressPercent: true,
  description: true,
  estimatedCompletionDate: true,
  completionDate: true,
  createdAt: true,
  submittedBy: { select: { name: true } },
  documents: {
    orderBy: { createdAt: "asc" },
    select: { id: true, originalName: true, mimeType: true, sizeBytes: true, createdAt: true },
  },
} satisfies Prisma.WorkProgressUpdateSelect;

export async function getWorkOrderForAdmin(id: string) {
  const wo = await db.workOrder.findUnique({
    where: { id },
    include: {
      vendor: { select: { id: true, businessName: true, contactPerson: true, phone: true, city: true, status: true, user: { select: { email: true } } } },
      createdBy: { select: { name: true } },
      verifiedBy: { select: { name: true } },
      updates: { orderBy: { createdAt: "desc" }, select: updateSelect },
      rating: { include: { ratedBy: { select: { name: true } } } },
      bidVersion: { select: { versionNumber: true } },
    },
  });
  if (!wo) return null;
  const history = await db.auditLog.findMany({
    where: { entityType: "WorkOrder", entityId: id },
    orderBy: { createdAt: "desc" },
    take: 15,
    select: { id: true, action: true, summary: true, createdAt: true, actor: { select: { name: true } } },
  });
  return { ...wo, awardedPrice: wo.awardedPrice.toFixed(2), quantity: wo.quantity.toString(), history };
}

export type AdminWorkOrderDetail = NonNullable<Awaited<ReturnType<typeof getWorkOrderForAdmin>>>;

/** Average rating over the vendor's rated, completed work orders. */
export async function getVendorRatingSummary(vendorId: string) {
  const agg = await db.vendorRating.aggregate({
    where: { vendorId, workOrder: { status: "COMPLETED" } },
    _avg: { qualityScore: true, timelinessScore: true, communicationScore: true },
    _count: { _all: true },
  });
  const count = agg._count._all;
  if (count === 0) return { count, quality: null, timeliness: null, communication: null, overall: null };
  const q = agg._avg.qualityScore ?? 0;
  const t = agg._avg.timelinessScore ?? 0;
  const m = agg._avg.communicationScore ?? 0;
  const fmt = (n: number) => (Math.round(n * 10) / 10).toFixed(1);
  return { count, quality: fmt(q), timeliness: fmt(t), communication: fmt(m), overall: fmt((q + t + m) / 3) };
}

export type VendorRatingSummary = Awaited<ReturnType<typeof getVendorRatingSummary>>;

/* ======================================================================== */
/* Vendor queries — own work orders only, mapped to explicit DTOs.           */
/* `vendorProfileId` MUST come from the verified session.                    */
/* ======================================================================== */

export type VendorWorkOrderListItemDTO = {
  id: string;
  workOrderNumber: string;
  tenderReference: string;
  tenderTitle: string;
  status: WorkOrderStatusValue;
  awardedPrice: string;
  requiredCompletionDate: Date;
  progressPercent: number;
  createdAt: Date;
};

export async function listVendorWorkOrders(vendorProfileId: string): Promise<VendorWorkOrderListItemDTO[]> {
  const rows = await db.workOrder.findMany({
    where: { vendorId: vendorProfileId },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      workOrderNumber: true,
      tenderReference: true,
      tenderTitle: true,
      status: true,
      awardedPrice: true,
      requiredCompletionDate: true,
      progressPercent: true,
      createdAt: true,
    },
  });
  return rows.map((r) => ({ ...r, awardedPrice: r.awardedPrice.toFixed(2) }));
}

export type VendorWorkUpdateDTO = {
  id: string;
  kind: "PROGRESS" | "COMPLETION";
  progressPercent: number;
  description: string;
  estimatedCompletionDate: Date | null;
  completionDate: Date | null;
  createdAt: Date;
  documents: { id: string; originalName: string; mimeType: string; sizeBytes: number; createdAt: Date }[];
};

export type VendorWorkOrderDetailDTO = VendorWorkOrderListItemDTO & {
  materialSpecification: string;
  brandSpecification: string | null;
  tenderSpecifications: string;
  quantity: string;
  unit: string;
  deliveryLocation: string;
  deliveryDays: number;
  workInstructions: string;
  estimatedCompletionDate: Date | null;
  acceptedAt: Date | null;
  declinedAt: Date | null;
  declineReason: string | null;
  completionSubmittedAt: Date | null;
  completionRejectionReason: string | null;
  completedAt: Date | null;
  cancelledAt: Date | null;
  cancellationReason: string | null;
  updates: VendorWorkUpdateDTO[];
  /** Own scores only, and only when VENDOR_RATINGS_VISIBLE=true. Never the admin comment. */
  rating: { qualityScore: number; timelinessScore: number; communicationScore: number } | null;
};

export async function getVendorWorkOrder(vendorProfileId: string, id: string): Promise<VendorWorkOrderDetailDTO | null> {
  const wo = await db.workOrder.findFirst({
    where: { id, vendorId: vendorProfileId },
    select: {
      id: true,
      workOrderNumber: true,
      tenderReference: true,
      tenderTitle: true,
      status: true,
      awardedPrice: true,
      requiredCompletionDate: true,
      progressPercent: true,
      createdAt: true,
      materialSpecification: true,
      brandSpecification: true,
      tenderSpecifications: true,
      quantity: true,
      unit: true,
      deliveryLocation: true,
      deliveryDays: true,
      workInstructions: true,
      estimatedCompletionDate: true,
      acceptedAt: true,
      declinedAt: true,
      declineReason: true,
      completionSubmittedAt: true,
      completionRejectionReason: true,
      completedAt: true,
      cancelledAt: true,
      cancellationReason: true,
      updates: {
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          kind: true,
          progressPercent: true,
          description: true,
          estimatedCompletionDate: true,
          completionDate: true,
          createdAt: true,
          documents: {
            orderBy: { createdAt: "asc" },
            select: { id: true, originalName: true, mimeType: true, sizeBytes: true, createdAt: true },
          },
        },
      },
      rating: { select: { qualityScore: true, timelinessScore: true, communicationScore: true } },
    },
  });
  if (!wo) return null;
  return {
    ...wo,
    awardedPrice: wo.awardedPrice.toFixed(2),
    quantity: wo.quantity.toString(),
    rating: serverEnv.VENDOR_RATINGS_VISIBLE ? wo.rating : null,
  };
}

/** Work order linked to a tender the vendor was awarded (for the tender page). */
export async function getVendorWorkOrderIdForTender(vendorProfileId: string, tenderId: string): Promise<string | null> {
  const wo = await db.workOrder.findFirst({ where: { tenderId, vendorId: vendorProfileId }, select: { id: true } });
  return wo?.id ?? null;
}

/* ======================================================================== */
/* Attachments                                                               */
/* ======================================================================== */

/** Admins: any work order file. Vendors: only files of their own work orders. */
export async function findDownloadableWorkOrderFile(
  user: { role: string; vendorProfileId: string | null; vendorStatus: string | null },
  fileId: string,
) {
  const doc = await db.workOrderDocument.findUnique({
    where: { id: fileId },
    select: { originalName: true, mimeType: true, storageKey: true, workOrder: { select: { vendorId: true } } },
  });
  if (!doc) return null;
  if (user.role === "ADMIN") return doc;
  if (user.role === "VENDOR" && user.vendorStatus === "APPROVED" && user.vendorProfileId === doc.workOrder.vendorId) return doc;
  return null;
}
