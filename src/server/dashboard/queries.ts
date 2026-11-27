import "server-only";

import { db } from "@/lib/db";
import { getWorkOrderCounts } from "@/server/work-orders/queries";

/** Admin dashboard data. Caller must authorise as ADMIN. */
export async function getAdminDashboard() {
  const [vendorGroups, tenderGroups, pendingVendors, recentActivity, upcomingDeadlines, awaitingAward, workOrders] = await Promise.all([
    db.vendorProfile.groupBy({ by: ["status"], _count: { _all: true } }),
    db.tender.groupBy({ by: ["status"], _count: { _all: true } }),
    db.vendorProfile.findMany({
      where: { status: "PENDING" },
      orderBy: { createdAt: "asc" },
      take: 5,
      select: {
        id: true,
        businessName: true,
        city: true,
        createdAt: true,
        categories: { select: { category: { select: { name: true } } }, take: 3 },
      },
    }),
    db.auditLog.findMany({
      orderBy: { createdAt: "desc" },
      take: 8,
      select: {
        id: true,
        action: true,
        summary: true,
        entityType: true,
        entityId: true,
        createdAt: true,
        actor: { select: { name: true } },
      },
    }),
    db.tender.findMany({
      where: { status: "PUBLISHED", bidDeadline: { gt: new Date() } },
      orderBy: { bidDeadline: "asc" },
      take: 4,
      select: { id: true, title: true, referenceNumber: true, bidDeadline: true, _count: { select: { bids: true } } },
    }),
    db.tender.findMany({
      where: { status: "CLOSED" },
      orderBy: { closedAt: "asc" },
      take: 5,
      select: { id: true, title: true, referenceNumber: true, closedAt: true, _count: { select: { bids: true } } },
    }),
    getWorkOrderCounts(),
  ]);

  const vendorCount = (s: string) => vendorGroups.find((g) => g.status === s)?._count._all ?? 0;
  const tenderCount = (s: string) => tenderGroups.find((g) => g.status === s)?._count._all ?? 0;

  return {
    stats: {
      totalVendors: vendorGroups.reduce((a, g) => a + g._count._all, 0),
      activeVendors: vendorCount("APPROVED"),
      pendingVendors: vendorCount("PENDING"),
      suspendedVendors: vendorCount("SUSPENDED"),
      totalTenders: tenderGroups.reduce((a, g) => a + g._count._all, 0),
      draftTenders: tenderCount("DRAFT"),
      publishedTenders: tenderCount("PUBLISHED"),
      closedTenders: tenderCount("CLOSED"),
      awardedTenders: tenderCount("AWARDED"),
    },
    pendingVendors,
    recentActivity,
    upcomingDeadlines,
    awaitingAward,
    workOrders,
  };
}
