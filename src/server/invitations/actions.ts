"use server";

import { refresh } from "next/cache";

import { assertAdmin } from "@/lib/auth/dal";
import { db } from "@/lib/db";
import { inviteVendorsSchema } from "@/lib/validations/bid";
import { idField } from "@/lib/validations/common";
import { ActionError, parseInput, runAction } from "@/server/action-utils";
import { recordAudit } from "@/server/audit";
import { createNotifications } from "@/server/notifications/core";
import type { ActionResult } from "@/types";

/**
 * Invite approved vendors to an open, published tender. Every vendor id is
 * re-validated on the server (APPROVED + active account); nothing is
 * trusted from the client.
 */
export async function inviteVendorsAction(tenderId: string, input: { vendorIds: string[] }): Promise<ActionResult> {
  return runAction(async () => {
    const admin = await assertAdmin();
    const id = parseInput(idField, tenderId);
    const { vendorIds } = parseInput(inviteVendorsSchema, input);
    const uniqueIds = [...new Set(vendorIds)];

    const invited = await db.$transaction(async (tx) => {
      const [row] = await tx.$queryRaw<
        { status: string; bidDeadline: Date | null; publicationDate: Date | null; now: Date; referenceNumber: string; title: string }[]
      >`SELECT "status"::text AS status, "bidDeadline", "publicationDate", "referenceNumber", "title", (now() AT TIME ZONE 'UTC') AS now
        FROM "Tender" WHERE "id" = ${id} FOR UPDATE`;
      if (!row) throw new ActionError("Tender not found.");
      if (row.status !== "PUBLISHED") throw new ActionError("Vendors can only be invited to published tenders.");
      if (!row.bidDeadline || row.bidDeadline <= row.now) {
        throw new ActionError("The bid deadline has passed. New invitations are not possible.");
      }
      if (row.publicationDate && row.publicationDate > row.now) {
        throw new ActionError("Vendors can be invited once the tender's publication date is reached.");
      }

      const eligible = await tx.vendorProfile.findMany({
        where: { id: { in: uniqueIds }, status: "APPROVED", user: { isActive: true } },
        select: { id: true, businessName: true, userId: true, invitations: { where: { tenderId: id }, select: { id: true, status: true } } },
      });
      if (eligible.length !== uniqueIds.length) {
        throw new ActionError("Only approved, active vendors can be invited. Please refresh the list and try again.");
      }

      const toInvite = eligible.filter((v) => !v.invitations[0] || v.invitations[0].status === "WITHDRAWN");
      if (toInvite.length === 0) throw new ActionError("The selected vendors are already invited.");

      for (const v of toInvite) {
        const existing = v.invitations[0];
        const invitation = existing
          ? await tx.tenderInvitation.update({
              where: { id: existing.id },
              data: { status: "INVITED", invitedById: admin.id, invitedAt: row.now, withdrawnAt: null, withdrawnById: null, viewedAt: null },
              select: { id: true },
            })
          : await tx.tenderInvitation.create({
              data: { tenderId: id, vendorId: v.id, invitedById: admin.id, invitedAt: row.now },
              select: { id: true },
            });
        await recordAudit(
          {
            actorId: admin.id,
            action: "VENDOR_INVITED",
            entityType: "Tender",
            entityId: id,
            summary: `Invited ${v.businessName} to tender ${row.referenceNumber}`,
            metadata: { vendorId: v.id, invitationId: invitation.id },
          },
          tx,
        );
      }

      await createNotifications(
        tx,
        toInvite.map((v) => ({
          userId: v.userId,
          type: "INVITATION" as const,
          title: "New tender invitation",
          body: `You are invited to submit a sealed bid for ${row.referenceNumber} — ${row.title}.`,
          href: `/vendor/tenders/${id}`,
        })),
      );
      return toInvite.length;
    });

    refresh();
    const skipped = uniqueIds.length - invited;
    return {
      ok: true,
      message: `${invited} vendor${invited === 1 ? "" : "s"} invited.${skipped ? ` ${skipped} already invited.` : ""}`,
    };
  });
}

/** Remove an invitation, only while the vendor has not submitted a bid. */
export async function withdrawInvitationAction(invitationId: string): Promise<ActionResult> {
  return runAction(async () => {
    const admin = await assertAdmin();
    const id = parseInput(idField, invitationId);

    await db.$transaction(async (tx) => {
      const invitation = await tx.tenderInvitation.findUnique({
        where: { id },
        select: {
          tenderId: true,
          vendor: { select: { id: true, businessName: true } },
          tender: { select: { referenceNumber: true, status: true } },
        },
      });
      if (!invitation) throw new ActionError("Invitation not found.");
      if (invitation.tender.status !== "PUBLISHED") {
        throw new ActionError("Invitations can only be removed while the tender is open.");
      }
      // Conditional update; row lock serialises with a concurrent bid submission.
      const updated = await tx.tenderInvitation.updateMany({
        where: { id, status: { in: ["INVITED", "VIEWED"] }, bid: { is: null } },
        data: { status: "WITHDRAWN", withdrawnAt: new Date(), withdrawnById: admin.id },
      });
      if (updated.count === 0) {
        throw new ActionError("This vendor has already submitted a bid, so the invitation cannot be removed.");
      }
      await recordAudit(
        {
          actorId: admin.id,
          action: "INVITATION_WITHDRAWN",
          entityType: "Tender",
          entityId: invitation.tenderId,
          summary: `Removed invitation of ${invitation.vendor.businessName} from tender ${invitation.tender.referenceNumber}`,
          metadata: { vendorId: invitation.vendor.id, invitationId: id },
        },
        tx,
      );
    });

    refresh();
    return { ok: true, message: "Invitation removed." };
  });
}
