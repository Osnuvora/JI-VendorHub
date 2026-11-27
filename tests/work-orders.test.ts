/**
 * Phase 3 service-level tests (work orders, completion, ratings).
 * Creates test data — refuses to run against Neon (see bidding.test.ts).
 */
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { after, before, describe, test } from "node:test";

import { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { bidFormSchema } from "@/lib/validations/bid";
import { submitBid } from "@/server/bids/submission";
import { closeDueTenders } from "@/server/tenders/closure-core";
import { storage } from "@/server/storage";
import { getVendorRatingSummary, getVendorWorkOrder, listVendorWorkOrders } from "@/server/work-orders/queries";
import {
  cancelWorkOrder,
  createWorkOrder,
  rateVendor,
  rejectCompletion,
  respondToWorkOrder,
  submitWorkUpdate,
  validateAttachments,
  verifyCompletion,
} from "@/server/work-orders/service";

if (/neon\.tech/i.test(process.env.DATABASE_URL ?? "") && process.env.ALLOW_TESTS_ON_NEON !== "1") {
  console.error("Refusing to run tests against a Neon database.");
  process.exit(1);
}

const tag = randomBytes(4).toString("hex");
type Vendor = { userId: string; vendorProfileId: string; name: string };
let admin = { id: "" };
let categoryId = "";
let alpha: Vendor;
let beta: Vendor;

const pktToday = () => new Date(Date.now() + 5 * 3600e3).toISOString().slice(0, 10);
const pktPlus = (days: number) => new Date(Date.now() + 5 * 3600e3 + days * 864e5).toISOString().slice(0, 10);

async function makeVendor(label: string): Promise<Vendor> {
  const user = await db.user.create({
    data: {
      email: `${label}.${tag}@wo.test`,
      name: `${label} owner`,
      passwordHash: "test-only",
      role: "VENDOR",
      vendorProfile: {
        create: {
          businessName: `${label} Works ${tag}`,
          contactPerson: label,
          phone: "0300 0000000",
          address: "Test",
          city: "Karachi",
          description: "Automated test vendor.",
          status: "APPROVED",
          categories: { create: { categoryId } },
        },
      },
    },
    select: { id: true, vendorProfile: { select: { id: true, businessName: true } } },
  });
  return { userId: user.id, vendorProfileId: user.vendorProfile!.id, name: user.vendorProfile!.businessName };
}

/** Published tender → both vendors bid → closed → awarded to `winner`. */
async function awardedTender(winner: Vendor, price = "150000.00") {
  const t = await db.tender.create({
    data: {
      referenceNumber: `WO-T-${tag}-${randomBytes(3).toString("hex")}`.toUpperCase(),
      title: `Work order test ${tag}`,
      description: "Test tender",
      categoryId,
      specifications: "Original specifications",
      quantity: new Prisma.Decimal("50"),
      unit: "pcs",
      deliveryLocation: "District office",
      requiredDeliveryDate: new Date(Date.now() + 30 * 864e5),
      bidDeadline: new Date(Date.now() + 3600e3),
      status: "PUBLISHED",
      publishedAt: new Date(),
      createdById: admin.id,
    },
    select: { id: true },
  });
  for (const v of [alpha, beta]) {
    await db.tenderInvitation.create({ data: { tenderId: t.id, vendorId: v.vendorProfileId, invitedById: admin.id } });
    await submitBid(
      v,
      t.id,
      bidFormSchema.parse({
        totalPrice: v === winner ? price : "999999",
        materialDescription: `Material offered by ${v.name}`,
        brandSpecification: "BrandX",
        deliveryDays: "10",
        priceValidityDays: "30",
        notes: "",
      }),
    );
  }
  await db.$executeRaw`UPDATE "Tender" SET "bidDeadline" = (now() AT TIME ZONE 'UTC') - interval '1 second' WHERE "id" = ${t.id}`;
  await closeDueTenders(db);
  const bid = await db.bid.findFirstOrThrow({ where: { tenderId: t.id, vendorId: winner.vendorProfileId } });
  await db.tenderAward.create({
    data: { tenderId: t.id, bidId: bid.id, bidVersionId: bid.currentVersionId!, vendorId: winner.vendorProfileId, note: "Test award", awardedById: admin.id },
  });
  await db.tender.update({ where: { id: t.id }, data: { status: "AWARDED" } });
  return t.id;
}

const pdf = () => new File([Buffer.from("%PDF-1.4\n%%EOF\n")], "site-photo.pdf", { type: "application/pdf" });
const woInput = { requiredCompletionDate: pktPlus(10), workInstructions: "Install at the main gate before Friday.", adminNotes: "Internal: vendor was slow last year." };

before(async () => {
  admin = await db.user.create({ data: { email: `admin.${tag}@wo.test`, name: "WO Admin", passwordHash: "x", role: "ADMIN" }, select: { id: true } });
  categoryId = (await db.serviceCategory.create({ data: { name: `WO cat ${tag}`, slug: `wo-cat-${tag}` }, select: { id: true } })).id;
  alpha = await makeVendor("Alpha");
  beta = await makeVendor("Beta");
});

after(async () => {
  const docs = await db.workOrderDocument.findMany({ where: { uploadedBy: { email: { endsWith: `${tag}@wo.test` } } }, select: { storageKey: true } });
  for (const d of docs) await storage.delete(d.storageKey).catch(() => undefined);
  await db.$disconnect();
});

describe("work order lifecycle", () => {
  let tenderId = "";
  let woId = "";

  test("cannot create a work order for an unawarded tender", async () => {
    const t = await db.tender.create({
      data: {
        referenceNumber: `WO-U-${tag}`.toUpperCase(), title: "Unawarded", description: "x", categoryId, specifications: "x",
        quantity: new Prisma.Decimal("1"), unit: "pcs", deliveryLocation: "x", status: "PUBLISHED", publishedAt: new Date(),
        bidDeadline: new Date(Date.now() + 3600e3), createdById: admin.id,
      },
      select: { id: true },
    });
    await assert.rejects(createWorkOrder(admin, t.id, woInput), /only be created for an awarded tender/);
  });

  test("admin creates a work order with a snapshot of the award", async () => {
    tenderId = await awardedTender(alpha, "150000.00");
    const wo = await createWorkOrder(admin, tenderId, woInput);
    woId = wo.id;
    assert.match(wo.workOrderNumber, /^WO-\d{4}-\d{3,}$/);
    const row = await db.workOrder.findUniqueOrThrow({ where: { id: woId } });
    assert.equal(row.status, "ISSUED");
    assert.equal(row.vendorId, alpha.vendorProfileId);
    assert.equal(row.awardedPrice.toFixed(2), "150000.00");
    assert.equal(row.materialSpecification, `Material offered by ${alpha.name}`);
    assert.equal(row.tenderSpecifications, "Original specifications");
    assert.equal(row.deliveryDays, 10);
    assert.equal(await db.notification.count({ where: { userId: alpha.userId, type: "WORK_ORDER_ISSUED" } }), 1);
  });

  test("only one work order per award", async () => {
    await assert.rejects(createWorkOrder(admin, tenderId, woInput), /already exists/);
  });

  test("required completion date cannot be in the past", async () => {
    const t2 = await awardedTender(beta);
    await assert.rejects(createWorkOrder(admin, t2, { ...woInput, requiredCompletionDate: "2020-01-01" }), /cannot be in the past/);
  });

  test("agreed terms are immutable and unaffected by later tender edits", async () => {
    await assert.rejects(db.workOrder.update({ where: { id: woId }, data: { awardedPrice: new Prisma.Decimal("1") } }), /immutable/);
    await assert.rejects(db.$executeRaw`DELETE FROM "WorkOrder" WHERE "id" = ${woId}`, /cannot be deleted/);
    await db.tender.update({ where: { id: tenderId }, data: { specifications: "CHANGED LATER" } });
    const row = await db.workOrder.findUniqueOrThrow({ where: { id: woId } });
    assert.equal(row.tenderSpecifications, "Original specifications");
  });

  test("another vendor cannot see or act on the work order", async () => {
    assert.equal(await getVendorWorkOrder(beta.vendorProfileId, woId), null);
    assert.equal((await listVendorWorkOrders(beta.vendorProfileId)).some((w) => w.id === woId), false);
    await assert.rejects(respondToWorkOrder(beta, woId, { accept: true }), /Work order not found/);
    await assert.rejects(
      submitWorkUpdate(beta, woId, { kind: "PROGRESS", values: { progressPercent: "50", description: "hijack", estimatedCompletionDate: "" } }, []),
      /Work order not found/,
    );
    await assert.rejects(respondToWorkOrder({ userId: beta.userId, vendorProfileId: alpha.vendorProfileId }, woId, { accept: true }), /Only approved vendors/);
  });

  test("vendor DTO hides admin notes and the rating comment", async () => {
    const dto = await getVendorWorkOrder(alpha.vendorProfileId, woId);
    assert.ok(dto);
    const json = JSON.stringify(dto);
    assert.ok(!json.includes("Internal: vendor was slow"));
    assert.ok(!("adminNotes" in dto));
    assert.ok(!("createdById" in dto) && !("vendorId" in dto));
  });

  test("progress cannot be reported before acceptance", async () => {
    await assert.rejects(
      submitWorkUpdate(alpha, woId, { kind: "PROGRESS", values: { progressPercent: "10", description: "Started", estimatedCompletionDate: "" } }, []),
      /accept the work order/,
    );
  });

  test("vendor accepts once", async () => {
    await respondToWorkOrder(alpha, woId, { accept: true });
    assert.equal((await db.workOrder.findUniqueOrThrow({ where: { id: woId } })).status, "ACCEPTED");
    await assert.rejects(respondToWorkOrder(alpha, woId, { accept: false, reason: "changed mind" }), /already been responded/);
    assert.ok((await db.notification.count({ where: { userId: admin.id, type: "WORK_ORDER_RESPONSE" } })) >= 1);
  });

  test("vendor reports progress with an attachment", async () => {
    const files = await validateAttachments([pdf()]);
    await submitWorkUpdate(alpha, woId, { kind: "PROGRESS", values: { progressPercent: "40", description: "Frames fabricated", estimatedCompletionDate: pktPlus(5) } }, files);
    const row = await db.workOrder.findUniqueOrThrow({ where: { id: woId }, include: { documents: true } });
    assert.equal(row.status, "IN_PROGRESS");
    assert.equal(row.progressPercent, 40);
    assert.equal(row.documents.length, 1);
    assert.ok(await storage.get(row.documents[0].storageKey), "file stored");
    assert.ok((await db.notification.count({ where: { userId: admin.id, type: "WORK_PROGRESS" } })) >= 1);
  });

  test("spoofed attachment is rejected", async () => {
    const fake = new File([Buffer.from("MZ not a pdf")], "photo.pdf", { type: "application/pdf" });
    await assert.rejects(validateAttachments([fake]), /does not match/);
  });

  test("progress updates are append-only", async () => {
    const u = await db.workProgressUpdate.findFirstOrThrow({ where: { workOrderId: woId } });
    await assert.rejects(db.workProgressUpdate.update({ where: { id: u.id }, data: { description: "edited" } }), /append-only/);
  });

  test("completion date cannot be in the future; rating not possible before completion", async () => {
    await assert.rejects(
      submitWorkUpdate(alpha, woId, { kind: "COMPLETION", values: { completionDate: pktPlus(3), completionNotes: "Done early" } }, []),
      /cannot be in the future/,
    );
    await assert.rejects(rateVendor(admin, woId, { qualityScore: 5, timelinessScore: 5, communicationScore: 5, comment: "" }), /only be rated after/);
  });

  test("vendor submits completion; admin rejects it back to in progress", async () => {
    await submitWorkUpdate(alpha, woId, { kind: "COMPLETION", values: { completionDate: pktToday(), completionNotes: "All installed" } }, []);
    assert.equal((await db.workOrder.findUniqueOrThrow({ where: { id: woId } })).status, "COMPLETION_SUBMITTED");
    await rejectCompletion(admin, woId, "Two panels are loose.");
    const row = await db.workOrder.findUniqueOrThrow({ where: { id: woId } });
    assert.equal(row.status, "IN_PROGRESS");
    assert.equal(row.progressPercent, 40, "progress restored to last report");
    assert.equal(row.completionRejectionReason, "Two panels are loose.");
    assert.equal(await db.notification.count({ where: { userId: alpha.userId, type: "COMPLETION_REJECTED" } }), 1);
  });

  test("admin verifies completion", async () => {
    await submitWorkUpdate(alpha, woId, { kind: "COMPLETION", values: { completionDate: pktToday(), completionNotes: "Fixed and handed over" } }, []);
    await verifyCompletion(admin, woId);
    const row = await db.workOrder.findUniqueOrThrow({ where: { id: woId } });
    assert.equal(row.status, "COMPLETED");
    assert.equal(row.verifiedById, admin.id);
    await assert.rejects(verifyCompletion(admin, woId), /Only submitted completions/);
    await assert.rejects(cancelWorkOrder(admin, woId, "too late"), /can no longer be cancelled/);
  });

  test("admin rates once; ratings cannot be edited; average computed", async () => {
    await rateVendor(admin, woId, { qualityScore: 5, timelinessScore: 3, communicationScore: 4, comment: "Private remark" });
    await assert.rejects(rateVendor(admin, woId, { qualityScore: 1, timelinessScore: 1, communicationScore: 1, comment: "" }), /already been rated/);
    const r = await db.vendorRating.findUniqueOrThrow({ where: { workOrderId: woId } });
    await assert.rejects(db.vendorRating.update({ where: { id: r.id }, data: { qualityScore: 1 } }), /append-only/);
    const summary = await getVendorRatingSummary(alpha.vendorProfileId);
    assert.equal(summary.count, 1);
    assert.equal(summary.overall, "4.0");
    assert.equal(summary.quality, "5.0");
    const dto = await getVendorWorkOrder(alpha.vendorProfileId, woId);
    assert.equal(dto?.rating, null, "ratings hidden from vendors unless VENDOR_RATINGS_VISIBLE=true");
    assert.ok(!JSON.stringify(dto).includes("Private remark"));
  });

  test("audit trail covers the lifecycle", async () => {
    const actions = (await db.auditLog.findMany({ where: { entityType: "WorkOrder", entityId: woId }, select: { action: true } })).map((a) => a.action);
    for (const a of ["WORK_ORDER_CREATED", "WORK_ORDER_ACCEPTED", "WORK_PROGRESS_UPDATED", "WORK_COMPLETION_SUBMITTED", "WORK_COMPLETION_REJECTED", "WORK_COMPLETION_VERIFIED", "VENDOR_RATED"]) {
      assert.ok(actions.includes(a as never), `missing ${a}`);
    }
  });
});

describe("decline and cancel", () => {
  test("vendor declines with a reason; declined work order cannot be cancelled", async () => {
    const t = await awardedTender(beta);
    const wo = await createWorkOrder(admin, t, woInput);
    await respondToWorkOrder(beta, wo.id, { accept: false, reason: "Material no longer available" });
    const row = await db.workOrder.findUniqueOrThrow({ where: { id: wo.id } });
    assert.equal(row.status, "DECLINED");
    assert.equal(row.declineReason, "Material no longer available");
    await assert.rejects(cancelWorkOrder(admin, wo.id, "cleanup"), /can no longer be cancelled/);
  });

  test("admin cancels an issued work order and the vendor is notified", async () => {
    const t = await awardedTender(alpha);
    const wo = await createWorkOrder(admin, t, woInput);
    await cancelWorkOrder(admin, wo.id, "Event postponed");
    assert.equal((await db.workOrder.findUniqueOrThrow({ where: { id: wo.id } })).status, "CANCELLED");
    assert.ok((await db.notification.count({ where: { userId: alpha.userId, type: "WORK_ORDER_CANCELLED" } })) >= 1);
    await assert.rejects(respondToWorkOrder(alpha, wo.id, { accept: true }), /has been cancelled/);
  });
});
