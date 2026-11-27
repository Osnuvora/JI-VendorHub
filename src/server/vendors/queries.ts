import "server-only";

import type { Prisma, VendorStatus } from "@/generated/prisma/client";
import { PAGE_SIZE, VENDOR_STATUSES } from "@/lib/constants";
import { db } from "@/lib/db";

/*
 * Admin vendor queries. Callers MUST have authorised the user as ADMIN
 * (requireAdmin / assertAdmin) before calling these.
 */

export async function listVendors(params: { q?: string; status?: VendorStatus; page?: number }) {
  const page = params.page ?? 1;
  const search = params.q?.trim();

  const where: Prisma.VendorProfileWhereInput = {
    ...(params.status ? { status: params.status } : {}),
    ...(search
      ? {
          OR: [
            { businessName: { contains: search, mode: "insensitive" } },
            { contactPerson: { contains: search, mode: "insensitive" } },
            { city: { contains: search, mode: "insensitive" } },
            { phone: { contains: search } },
            { ntn: { contains: search, mode: "insensitive" } },
            { user: { email: { contains: search, mode: "insensitive" } } },
          ],
        }
      : {}),
  };

  const [rows, total, grouped] = await Promise.all([
    db.vendorProfile.findMany({
      where,
      orderBy: [{ createdAt: "desc" }],
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      select: {
        id: true,
        businessName: true,
        contactPerson: true,
        phone: true,
        city: true,
        status: true,
        createdAt: true,
        user: { select: { email: true } },
        categories: {
          select: { category: { select: { id: true, name: true } } },
          orderBy: { category: { sortOrder: "asc" } },
        },
      },
    }),
    db.vendorProfile.count({ where }),
    db.vendorProfile.groupBy({ by: ["status"], _count: { _all: true } }),
  ]);

  const statusCounts = Object.fromEntries(VENDOR_STATUSES.map((s) => [s, 0])) as Record<VendorStatus, number>;
  for (const g of grouped) statusCounts[g.status] = g._count._all;

  return {
    rows,
    total,
    page,
    pageCount: Math.max(1, Math.ceil(total / PAGE_SIZE)),
    statusCounts,
    allCount: Object.values(statusCounts).reduce((a, b) => a + b, 0),
  };
}

export async function getVendorForAdmin(id: string) {
  const vendor = await db.vendorProfile.findUnique({
    where: { id },
    include: {
      user: { select: { id: true, email: true, lastLoginAt: true, createdAt: true } },
      reviewedBy: { select: { name: true } },
      categories: {
        include: { category: { select: { id: true, name: true, isActive: true } } },
        orderBy: { category: { sortOrder: "asc" } },
      },
    },
  });
  if (!vendor) return null;

  const history = await db.auditLog.findMany({
    where: { entityType: "Vendor", entityId: id },
    orderBy: { createdAt: "desc" },
    take: 10,
    select: { id: true, action: true, summary: true, createdAt: true, actor: { select: { name: true } } },
  });

  return { ...vendor, history };
}

export type AdminVendorDetail = NonNullable<Awaited<ReturnType<typeof getVendorForAdmin>>>;

/**
 * A vendor's own profile. The id must come from the verified session
 * (requireVendor), never from user input.
 */
export async function getOwnVendorProfile(vendorProfileId: string) {
  return db.vendorProfile.findUniqueOrThrow({
    where: { id: vendorProfileId },
    select: {
      id: true,
      businessName: true,
      contactPerson: true,
      phone: true,
      address: true,
      city: true,
      ntn: true,
      description: true,
      status: true,
      statusReason: true,
      reviewedAt: true,
      createdAt: true,
      updatedAt: true,
      user: { select: { email: true } },
      categories: {
        select: { category: { select: { id: true, name: true } } },
        orderBy: { category: { sortOrder: "asc" } },
      },
    },
  });
}

export type OwnVendorProfile = Awaited<ReturnType<typeof getOwnVendorProfile>>;
