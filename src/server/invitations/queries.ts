import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";

/* Admin invitation queries. Callers MUST authorise as ADMIN first. */

/** Approved, active vendors with their invitation state for this tender. */
export async function listInvitableVendors(tenderId: string, params: { categoryId?: string; q?: string }) {
  const search = params.q?.trim();
  const where: Prisma.VendorProfileWhereInput = {
    status: "APPROVED",
    user: { isActive: true },
    ...(params.categoryId ? { categories: { some: { categoryId: params.categoryId } } } : {}),
    ...(search
      ? {
          OR: [
            { businessName: { contains: search, mode: "insensitive" } },
            { city: { contains: search, mode: "insensitive" } },
            { contactPerson: { contains: search, mode: "insensitive" } },
          ],
        }
      : {}),
  };

  const vendors = await db.vendorProfile.findMany({
    where,
    orderBy: { businessName: "asc" },
    take: 200,
    select: {
      id: true,
      businessName: true,
      city: true,
      categories: {
        select: { category: { select: { id: true, name: true } } },
        orderBy: { category: { sortOrder: "asc" } },
      },
      invitations: { where: { tenderId }, select: { status: true } },
    },
  });

  return vendors.map((v) => ({
    id: v.id,
    businessName: v.businessName,
    city: v.city,
    categories: v.categories.map((c) => c.category),
    invitationStatus: v.invitations[0]?.status ?? null,
  }));
}

export type InvitableVendor = Awaited<ReturnType<typeof listInvitableVendors>>[number];

export async function listTenderInvitations(tenderId: string) {
  const rows = await db.tenderInvitation.findMany({
    where: { tenderId },
    orderBy: [{ invitedAt: "asc" }],
    select: {
      id: true,
      status: true,
      invitedAt: true,
      viewedAt: true,
      withdrawnAt: true,
      invitedBy: { select: { name: true } },
      vendor: { select: { id: true, businessName: true, city: true, status: true } },
      bid: { select: { versionCount: true, firstSubmittedAt: true, lastSubmittedAt: true } },
    },
  });
  return rows;
}

export type TenderInvitationRow = Awaited<ReturnType<typeof listTenderInvitations>>[number];
