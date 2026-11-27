"use server";

import { refresh, revalidatePath } from "next/cache";

import type { AuditAction, VendorStatus } from "@/generated/prisma/client";
import { assertAdmin, assertVendor } from "@/lib/auth/dal";
import { db } from "@/lib/db";
import { idField } from "@/lib/validations/common";
import {
  vendorAdminUpdateSchema,
  vendorSelfUpdateSchema,
  vendorStatusActionSchema,
  type VendorAdminUpdateInput,
  type VendorSelfUpdateInput,
  type VendorStatusAction,
} from "@/lib/validations/vendor";
import { ActionError, isUniqueViolation, parseInput, runAction } from "@/server/action-utils";
import { recordAudit } from "@/server/audit";
import type { ActionResult } from "@/types";

const TRANSITIONS: Record<
  VendorStatusAction,
  { from: VendorStatus[]; to: VendorStatus; audit: AuditAction; verb: string }
> = {
  approve: { from: ["PENDING", "REJECTED"], to: "APPROVED", audit: "VENDOR_APPROVED", verb: "Approved" },
  reject: { from: ["PENDING"], to: "REJECTED", audit: "VENDOR_REJECTED", verb: "Rejected" },
  suspend: { from: ["APPROVED"], to: "SUSPENDED", audit: "VENDOR_SUSPENDED", verb: "Suspended" },
  reactivate: { from: ["SUSPENDED"], to: "APPROVED", audit: "VENDOR_REACTIVATED", verb: "Reactivated" },
};

export async function changeVendorStatusAction(
  vendorId: string,
  input: { action: VendorStatusAction; reason: string },
): Promise<ActionResult> {
  return runAction(async () => {
    const admin = await assertAdmin();
    const id = parseInput(idField, vendorId);
    const { action, reason } = parseInput(vendorStatusActionSchema, input);
    const rule = TRANSITIONS[action];

    await db.$transaction(async (tx) => {
      // Conditional update: only succeeds if the current status allows it.
      const updated = await tx.vendorProfile.updateMany({
        where: { id, status: { in: rule.from } },
        data: {
          status: rule.to,
          statusReason: action === "reject" || action === "suspend" ? reason : null,
          reviewedAt: new Date(),
          reviewedById: admin.id,
        },
      });
      if (updated.count === 0) {
        throw new ActionError("This vendor's status has changed. Please refresh and try again.");
      }
      const vendor = await tx.vendorProfile.findUniqueOrThrow({
        where: { id },
        select: { businessName: true },
      });
      await recordAudit(
        {
          actorId: admin.id,
          action: rule.audit,
          entityType: "Vendor",
          entityId: id,
          summary: `${rule.verb} vendor ${vendor.businessName}`,
          metadata: reason ? { reason } : undefined,
        },
        tx,
      );
    });

    refresh();
    return { ok: true, message: `Vendor ${rule.verb.toLowerCase()}.` };
  });
}

export async function adminUpdateVendorAction(
  vendorId: string,
  input: VendorAdminUpdateInput,
): Promise<ActionResult> {
  return runAction(async () => {
    const admin = await assertAdmin();
    const id = parseInput(idField, vendorId);
    const data = parseInput(vendorAdminUpdateSchema, input);

    const current = await db.vendorProfile.findUnique({
      where: { id },
      select: {
        userId: true,
        businessName: true,
        contactPerson: true,
        phone: true,
        address: true,
        city: true,
        ntn: true,
        description: true,
        user: { select: { email: true } },
        categories: { select: { categoryId: true } },
      },
    });
    if (!current) throw new ActionError("Vendor not found.");

    // Categories already assigned stay valid even if since deactivated.
    const currentCategoryIds = new Set(current.categories.map((c) => c.categoryId));
    const requested = [...new Set(data.categoryIds)];
    const valid = await db.serviceCategory.findMany({
      where: { id: { in: requested }, OR: [{ isActive: true }, { id: { in: [...currentCategoryIds] } }] },
      select: { id: true },
    });
    if (valid.length !== requested.length) {
      throw new ActionError("One or more selected categories are not available.", {
        categoryIds: ["Please review the category selection."],
      });
    }

    const changed: string[] = (
      ["businessName", "contactPerson", "phone", "address", "city", "description"] as const
    ).filter((k) => current[k] !== data[k]);
    if ((current.ntn ?? "") !== data.ntn) changed.push("ntn");
    if (current.user.email !== data.email) changed.push("email");
    const categoriesChanged =
      requested.length !== currentCategoryIds.size || requested.some((c) => !currentCategoryIds.has(c));
    if (categoriesChanged) changed.push("categories");

    try {
      await db.$transaction(async (tx) => {
        await tx.user.update({
          where: { id: current.userId },
          data: { email: data.email, name: data.contactPerson },
        });
        await tx.vendorProfile.update({
          where: { id },
          data: {
            businessName: data.businessName,
            contactPerson: data.contactPerson,
            phone: data.phone,
            address: data.address,
            city: data.city,
            ntn: data.ntn || null,
            description: data.description,
          },
        });
        if (categoriesChanged) {
          await tx.vendorServiceCategory.deleteMany({ where: { vendorId: id } });
          await tx.vendorServiceCategory.createMany({
            data: requested.map((categoryId) => ({ vendorId: id, categoryId })),
          });
        }
        await recordAudit(
          {
            actorId: admin.id,
            action: "VENDOR_UPDATED",
            entityType: "Vendor",
            entityId: id,
            summary: `Updated vendor ${data.businessName}`,
            metadata: { fields: changed },
          },
          tx,
        );
      });
    } catch (error) {
      if (isUniqueViolation(error, "email")) {
        throw new ActionError("Another account already uses this email.", {
          email: ["Another account already uses this email."],
        });
      }
      throw error;
    }

    revalidatePath(`/admin/vendors/${id}`);
    return { ok: true, message: "Vendor details saved." };
  });
}

/**
 * Vendor edits their own profile. The profile id comes from the session,
 * so a vendor can never modify another vendor's record.
 */
export async function updateOwnVendorProfileAction(input: VendorSelfUpdateInput): Promise<ActionResult> {
  return runAction(async () => {
    const vendor = await assertVendor();
    const data = parseInput(vendorSelfUpdateSchema, input);

    await db.$transaction(async (tx) => {
      const profile = await tx.vendorProfile.update({
        where: { id: vendor.vendorProfileId },
        data: {
          contactPerson: data.contactPerson,
          phone: data.phone,
          address: data.address,
          city: data.city,
          ntn: data.ntn || null,
          description: data.description,
        },
        select: { businessName: true },
      });
      await tx.user.update({ where: { id: vendor.id }, data: { name: data.contactPerson } });
      await recordAudit(
        {
          actorId: vendor.id,
          action: "VENDOR_PROFILE_SELF_UPDATED",
          entityType: "Vendor",
          entityId: vendor.vendorProfileId,
          summary: `${profile.businessName} updated their profile`,
        },
        tx,
      );
    });

    refresh();
    return { ok: true, message: "Profile updated." };
  });
}
