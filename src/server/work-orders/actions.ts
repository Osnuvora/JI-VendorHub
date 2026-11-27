"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";

import { assertAdmin, assertVendor } from "@/lib/auth/dal";
import { idField } from "@/lib/validations/common";
import {
  cancelWorkOrderSchema,
  createWorkOrderSchema,
  declineWorkOrderSchema,
  rejectCompletionSchema,
  vendorRatingSchema,
  type CreateWorkOrderInput,
  type VendorRatingInput,
} from "@/lib/validations/work-order";
import { parseInput, runAction } from "@/server/action-utils";
import {
  cancelWorkOrder,
  createWorkOrder,
  rateVendor,
  rejectCompletion,
  respondToWorkOrder,
  verifyCompletion,
} from "@/server/work-orders/service";
import type { ActionResult } from "@/types";

/* Every action authorises on the server; vendor identity comes from the session. */

export async function createWorkOrderAction(tenderId: string, input: CreateWorkOrderInput): Promise<ActionResult> {
  return runAction(async () => {
    const admin = await assertAdmin();
    const id = parseInput(idField, tenderId);
    const values = parseInput(createWorkOrderSchema, input);
    const wo = await createWorkOrder(admin, id, values);
    redirect(`/admin/work-orders/${wo.id}?created=1`);
  });
}

export async function acceptWorkOrderAction(workOrderId: string): Promise<ActionResult> {
  return runAction(async () => {
    const vendor = await assertVendor();
    const id = parseInput(idField, workOrderId);
    await respondToWorkOrder({ userId: vendor.id, vendorProfileId: vendor.vendorProfileId }, id, { accept: true });
    refresh();
    return { ok: true, message: "Work order accepted. You can now report progress." };
  });
}

export async function declineWorkOrderAction(workOrderId: string, input: { reason: string }): Promise<ActionResult> {
  return runAction(async () => {
    const vendor = await assertVendor();
    const id = parseInput(idField, workOrderId);
    const { reason } = parseInput(declineWorkOrderSchema, input);
    await respondToWorkOrder({ userId: vendor.id, vendorProfileId: vendor.vendorProfileId }, id, { accept: false, reason });
    refresh();
    return { ok: true, message: "Work order declined. The procurement office has been notified." };
  });
}

export async function verifyCompletionAction(workOrderId: string): Promise<ActionResult> {
  return runAction(async () => {
    const admin = await assertAdmin();
    await verifyCompletion(admin, parseInput(idField, workOrderId));
    refresh();
    return { ok: true, message: "Completion verified. The work order is now completed." };
  });
}

export async function rejectCompletionAction(workOrderId: string, input: { reason: string }): Promise<ActionResult> {
  return runAction(async () => {
    const admin = await assertAdmin();
    const id = parseInput(idField, workOrderId);
    const { reason } = parseInput(rejectCompletionSchema, input);
    await rejectCompletion(admin, id, reason);
    refresh();
    return { ok: true, message: "Completion rejected. The work order is back in progress." };
  });
}

export async function cancelWorkOrderAction(workOrderId: string, input: { reason: string }): Promise<ActionResult> {
  return runAction(async () => {
    const admin = await assertAdmin();
    const id = parseInput(idField, workOrderId);
    const { reason } = parseInput(cancelWorkOrderSchema, input);
    await cancelWorkOrder(admin, id, reason);
    refresh();
    return { ok: true, message: "Work order cancelled." };
  });
}

export async function rateVendorAction(workOrderId: string, input: VendorRatingInput): Promise<ActionResult> {
  return runAction(async () => {
    const admin = await assertAdmin();
    const id = parseInput(idField, workOrderId);
    const values = parseInput(vendorRatingSchema, input);
    await rateVendor(admin, id, values);
    refresh();
    return { ok: true, message: "Rating saved." };
  });
}
