/**
 * Tender editing rules (drafts, open published tenders, read-only states).
 * Service-level tests against DATABASE_URL (never Neon).
 */
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { after, before, describe, test } from "node:test";

import { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { toLocalDateInput, toLocalDateTimeInput } from "@/lib/datetime";
import { editBlockReason } from "@/lib/tender-lifecycle";
import { bidFormSchema } from "@/lib/validations/bid";
import { tenderFormSchema, type TenderFormInput } from "@/lib/validations/tender";
import { submitBid, type BidSubmitter } from "@/server/bids/submission";
import { getVendorTenderDetail } from "@/server/bids/vendor-queries";
import { editTender } from "@/server/tenders/editing";
import { archiveTender } from "@/server/tenders/lifecycle";
import { closeDueTenders } from "@/server/tenders/closure-core";
import { createWorkOrder } from "@/server/work-orders/service";

if (/neon\.tech/i.test(process.env.DATABASE_URL ?? "") && process.env.ALLOW_TESTS_ON_NEON !== "1") {
  console.error("Refusing to run tests against a Neon database.");
  process.exit(1);
}

const tag = randomBytes(4).toString("hex");
const HOUR = 3600_000;
const DAY = 24 * HOUR;

let admin = { id: "" };
let categoryId = "";
let otherCategoryId = "";
let inactiveCategoryId = "";
let alpha: BidSubmitter;
let beta: BidSubmitter;

const bidInput = (price: string) =>
  bidFormSchema.parse({ totalPrice: price, materialDescription: "Test material", brandSpecification: "", deliveryDays: "7", priceValidityDays: "30", notes: "" });

async function makeVendor(label: string): Promise<BidSubmitter> {
  const user = await db.user.create({
    data: {
      email: `${label}.${tag}@editing.test.local`,
      name: `${label} owner`,
      passwordHash: "test-only-not-a-real-hash",
      role: "VENDOR",
      vendorProfile: {
        create: {
          businessName: `${label} Traders ${tag}`,
          contactPerson: `${label} owner`,
          phone: "0300 0000000",
          address: "Test address",
          city: "Karachi",
          description: "Test vendor created by automated tests.",
          status: "APPROVED",
          categories: { create: { categoryId } },
        },
      },
    },
    select: { id: true, vendorProfile: { select: { id: true } } },
  });
  return { userId: user.id, vendorProfileId: user.vendorProfile!.id };
}

async function makeTender(status: "DRAFT" | "PUBLISHED" = "PUBLISHED") {
  const now = Date.now();
  const t = await db.tender.create({
    data: {
      referenceNumber: `E-${tag}-${randomBytes(3).toString("hex")}`.toUpperCase(),
      title: `Editing tender ${tag}`,
      description: "Automated test tender",
      categoryId,
      specifications: "Original specifications",
      quantity: new Prisma.Decimal("10"),
      unit: "pcs",
      deliveryLocation: "Karachi",
      requiredDeliveryDate: new Date(Math.floor((now + 30 * DAY) / DAY) * DAY),
      // Whole minutes so the form round-trip is exact.
      publicationDate: status === "PUBLISHED" ? new Date(Math.floor((now - HOUR) / 60000) * 60000) : null,
      bidDeadline: new Date(Math.floor((now + 2 * DAY) / 60000) * 60000),
      status,
      publishedAt: status === "PUBLISHED" ? new Date(now - HOUR) : null,
      createdById: admin.id,
    },
    select: { id: true },
  });
  return t.id;
}

/** The values the edit page pre-fills, built exactly like the page does. */
async function formValues(id: string): Promise<TenderFormInput> {
  const t = await db.tender.findUniqueOrThrow({ where: { id } });
  return tenderFormSchema.parse({
    title: t.title,
    referenceNumber: t.referenceNumber,
    description: t.description,
    categoryId: t.categoryId,
    specifications: t.specifications,
    quantity: t.quantity.toString(),
    unit: t.unit,
    deliveryLocation: t.deliveryLocation,
    requiredDeliveryDate: toLocalDateInput(t.requiredDeliveryDate),
    publicationDate: toLocalDateTimeInput(t.publicationDate),
    bidDeadline: toLocalDateTimeInput(t.bidDeadline),
    additionalInstructions: t.additionalInstructions ?? "",
  });
}

const lastEditAudit = (id: string) =>
  db.auditLog.findFirst({ where: { entityId: id, action: "TENDER_UPDATED" }, orderBy: { createdAt: "desc" } });

const pktLocal = (ms: number) => toLocalDateTimeInput(new Date(ms));

async function bidSnapshot(tenderId: string) {
  return db.bid.findMany({
    where: { tenderId },
    orderBy: { vendorId: "asc" },
    select: {
      id: true,
      versionCount: true,
      currentVersionId: true,
      versions: { orderBy: { versionNumber: "asc" }, select: { id: true, totalPrice: true, submittedAt: true } },
    },
  });
}

before(async () => {
  const a = await db.user.create({
    data: { email: `admin.${tag}@editing.test.local`, name: "Editing Admin", passwordHash: "test-only", role: "ADMIN" },
    select: { id: true },
  });
  admin = { id: a.id };
  categoryId = (await db.serviceCategory.create({ data: { name: `Edit cat ${tag}`, slug: `edit-cat-${tag}` } })).id;
  otherCategoryId = (await db.serviceCategory.create({ data: { name: `Edit cat B ${tag}`, slug: `edit-cat-b-${tag}` } })).id;
  inactiveCategoryId = (await db.serviceCategory.create({ data: { name: `Edit cat off ${tag}`, slug: `edit-cat-off-${tag}`, isActive: false } })).id;
  alpha = await makeVendor("Alpha");
  beta = await makeVendor("Beta");
});

after(async () => {
  await db.$disconnect();
});

describe("draft tenders", () => {
  test("pre-filled values round-trip unchanged, and saving them records no change", async () => {
    const id = await makeTender("DRAFT");
    const values = await formValues(id);
    assert.equal(values.specifications, "Original specifications");
    assert.equal(values.quantity, "10");
    const result = await editTender(admin, id, values);
    assert.deepEqual(result.changedFields, []);
    assert.equal(await lastEditAudit(id), null);
  });

  test("a draft is edited and the audit lists the changed fields", async () => {
    const id = await makeTender("DRAFT");
    const values = await formValues(id);
    const newRef = `E-${tag}-NEW`.toUpperCase();
    const result = await editTender(admin, id, {
      ...values,
      title: "Edited draft title",
      referenceNumber: newRef,
      categoryId: otherCategoryId,
      quantity: "25.50",
      unit: "sets",
      specifications: "Updated specifications",
    });
    assert.deepEqual(result.changedFields.sort(), ["categoryId", "quantity", "referenceNumber", "specifications", "title", "unit"]);
    const t = await db.tender.findUniqueOrThrow({ where: { id } });
    assert.equal(t.title, "Edited draft title");
    assert.equal(t.referenceNumber, newRef);
    assert.equal(t.quantity.toString(), "25.5");
    assert.equal(t.status, "DRAFT");
    assert.equal(t.updatedById, admin.id);

    const audit = await lastEditAudit(id);
    const meta = audit!.metadata as { changedFields: string[]; changes: Record<string, { from: unknown; to: unknown }> };
    assert.equal(audit!.actorId, admin.id);
    assert.ok(meta.changedFields.includes("title"));
    assert.deepEqual(meta.changes.quantity, { from: "10", to: "25.5" });
    assert.deepEqual(meta.changes.categoryId, { from: `Edit cat ${tag}`, to: `Edit cat B ${tag}` });
    assert.equal(meta.changes.specifications, undefined, "long text is listed, not copied");
  });

  test("a duplicate reference number and an inactive category are rejected", async () => {
    const id = await makeTender("DRAFT");
    const other = await makeTender("DRAFT");
    const otherRef = (await db.tender.findUniqueOrThrow({ where: { id: other } })).referenceNumber;
    await assert.rejects(editTender(admin, id, { ...(await formValues(id)), referenceNumber: otherRef }), /already exists/);
    await assert.rejects(editTender(admin, id, { ...(await formValues(id)), categoryId: inactiveCategoryId }), /active service category/);
  });
});

describe("read-only tenders", () => {
  test("cancelled and archived tenders cannot be edited", async () => {
    const cancelled = await makeTender();
    await db.tender.update({ where: { id: cancelled }, data: { status: "CANCELLED", cancelledAt: new Date(), cancellationReason: "test" } });
    await assert.rejects(editTender(admin, cancelled, { ...(await formValues(cancelled)), title: "Nope" }), /Cancelled tenders cannot be edited/);

    const archived = await makeTender("DRAFT");
    await archiveTender(admin, archived);
    await assert.rejects(editTender(admin, archived, { ...(await formValues(archived)), title: "Nope" }), /Archived tenders cannot be edited/);
    assert.equal((await db.tender.findUniqueOrThrow({ where: { id: archived } })).title, `Editing tender ${tag}`);
  });

  test("closed tenders and open tenders past their deadline cannot be edited", async () => {
    const id = await makeTender();
    await submitBid(alpha, id, bidInput("1000.00"));
    await db.$executeRaw`UPDATE "Tender" SET "bidDeadline" = (now() AT TIME ZONE 'UTC') - interval '1 second' WHERE "id" = ${id}`;
    // Not yet closed by the job: still rejected by the deadline check.
    await assert.rejects(editTender(admin, id, { ...(await formValues(id)), title: "Late edit" }), /Bidding has closed/);
    await closeDueTenders(db);
    await assert.rejects(editTender(admin, id, { ...(await formValues(id)), title: "Late edit" }), /Bidding has closed/);
  });

  test("awarded tenders cannot be edited; bids, versions, award and work order stay intact", async () => {
    const id = await makeTender();
    await submitBid(alpha, id, bidInput("1500.00"));
    await submitBid(beta, id, bidInput("1700.00"));
    await db.$executeRaw`UPDATE "Tender" SET "bidDeadline" = (now() AT TIME ZONE 'UTC') - interval '1 second' WHERE "id" = ${id}`;
    await closeDueTenders(db);
    const bid = await db.bid.findFirstOrThrow({ where: { tenderId: id, vendorId: alpha.vendorProfileId } });
    await db.tenderAward.create({ data: { tenderId: id, bidId: bid.id, bidVersionId: bid.currentVersionId!, vendorId: alpha.vendorProfileId, note: "Test", awardedById: admin.id } });
    await db.tender.update({ where: { id }, data: { status: "AWARDED" } });
    const pkt = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi" }).format(new Date(Date.now() + 10 * DAY));
    const wo = await createWorkOrder(admin, id, { requiredCompletionDate: pkt, workInstructions: "Deliver to the office.", adminNotes: "" });

    const before = await bidSnapshot(id);
    await assert.rejects(editTender(admin, id, { ...(await formValues(id)), quantity: "1" }), /Bidding has closed/);
    assert.deepEqual(await bidSnapshot(id), before);
    const t = await db.tender.findUniqueOrThrow({ where: { id }, select: { status: true, quantity: true, award: { select: { id: true } } } });
    assert.equal(t.status, "AWARDED");
    assert.equal(t.quantity.toString(), "10");
    assert.ok(t.award);
    assert.equal((await db.workOrder.findUniqueOrThrow({ where: { id: wo.id } })).status, "ISSUED");
  });
});

describe("published tenders", () => {
  test("without bids: details and key terms can change; status stays PUBLISHED", async () => {
    const id = await makeTender();
    const values = await formValues(id);
    const newDeadline = pktLocal(Date.now() + 5 * DAY);
    const result = await editTender(admin, id, { ...values, title: "Updated open tender", quantity: "12", bidDeadline: newDeadline });
    assert.deepEqual(result.changedFields.sort(), ["bidDeadline", "quantity", "title"]);
    assert.equal(result.notifiedBidders, 0);
    const t = await db.tender.findUniqueOrThrow({ where: { id } });
    assert.equal(t.status, "PUBLISHED");
    assert.equal(toLocalDateTimeInput(t.bidDeadline), newDeadline);
  });

  test("reference number and publication date are locked", async () => {
    const id = await makeTender();
    const values = await formValues(id);
    await assert.rejects(editTender(admin, id, { ...values, referenceNumber: `X-${tag}`.toUpperCase() }), /reference number cannot change/);
    await assert.rejects(editTender(admin, id, { ...values, publicationDate: pktLocal(Date.now() - 2 * HOUR) }), /publication date cannot change/);
  });

  test("the deadline cannot move into the past or be removed", async () => {
    const id = await makeTender();
    const values = await formValues(id);
    await assert.rejects(editTender(admin, id, { ...values, bidDeadline: pktLocal(Date.now() - 10 * 60000) }), /deadline/i);
    await assert.rejects(editTender(admin, id, { ...values, bidDeadline: "" }), /deadline/i);
    const t = await db.tender.findUniqueOrThrow({ where: { id } });
    assert.ok(t.bidDeadline! > new Date(), "deadline unchanged");
  });

  test("with bids: critical changes need confirmation; bids and versions are preserved; bidders notified", async () => {
    const id = await makeTender();
    await submitBid(alpha, id, bidInput("1200.00"));
    await submitBid(alpha, id, bidInput("1150.00"));
    await submitBid(beta, id, bidInput("1300.00"));
    const before = await bidSnapshot(id);
    const values = await formValues(id);

    // Non-critical change: no confirmation needed, no notification.
    const r1 = await editTender(admin, id, { ...values, title: "Clarified title" });
    assert.deepEqual(r1.changedFields, ["title"]);
    assert.equal(r1.notifiedBidders, 0);

    // Critical change without confirmation is rejected and nothing is saved.
    const critical = { ...values, title: "Clarified title", quantity: "20", specifications: "Revised specifications" };
    await assert.rejects(editTender(admin, id, critical), (e: Error & { fieldErrors?: Record<string, string[]> }) => {
      assert.match(e.message, /sealed bids/);
      assert.deepEqual(e.fieldErrors?.confirmCriticalChange?.sort(), ["Quantity", "Specifications"]);
      return true;
    });
    assert.equal((await db.tender.findUniqueOrThrow({ where: { id } })).quantity.toString(), "10");

    // Confirmed: saved, bidders notified, bids untouched.
    const r2 = await editTender(admin, id, critical, { confirmCriticalChange: true });
    assert.deepEqual(r2.changedFields.sort(), ["quantity", "specifications"]);
    assert.equal(r2.notifiedBidders, 2);
    assert.deepEqual(await bidSnapshot(id), before, "bids and versions unchanged");
    const t = await db.tender.findUniqueOrThrow({ where: { id } });
    assert.equal(t.status, "PUBLISHED");
    assert.equal(t.quantity.toString(), "20");

    const notes = await db.notification.findMany({ where: { type: "TENDER_AMENDED", href: `/vendor/tenders/${id}` } });
    assert.deepEqual(notes.map((n) => n.userId).sort(), [alpha.userId, beta.userId].sort());
    for (const n of notes) assert.ok(!/1150|1200|1300|Traders/.test(n.body), "no bid data or vendor names in notifications");

    // Audit: changed fields recorded, no bid data.
    const audit = await lastEditAudit(id);
    const json = JSON.stringify(audit);
    assert.ok(json.includes("quantity") && json.includes("specifications"));
    assert.ok(!/1150|1200|1300|Traders|vendorId|bidId/.test(json), "no bid data in the audit entry");

    // Vendors still only see their own bid, now against the updated terms.
    const dto = await getVendorTenderDetail(beta.vendorProfileId, id);
    assert.equal(dto?.quantity, "20");
    assert.equal(dto?.bid?.current?.totalPrice, "1300.00");
    assert.ok(!JSON.stringify(dto).includes("1150.00"));
  });

  test("with bids: extending the deadline needs confirmation and keeps bidding open", async () => {
    const id = await makeTender();
    await submitBid(alpha, id, bidInput("900.00"));
    const values = await formValues(id);
    const later = pktLocal(Date.now() + 7 * DAY);
    await assert.rejects(editTender(admin, id, { ...values, bidDeadline: later }), /sealed bids/);
    await editTender(admin, id, { ...values, bidDeadline: later }, { confirmCriticalChange: true });
    // Vendor can still revise after the change.
    await submitBid(alpha, id, bidInput("880.00"));
    const bid = await db.bid.findFirstOrThrow({ where: { tenderId: id, vendorId: alpha.vendorProfileId } });
    assert.equal(bid.versionCount, 2);
  });
});

describe("rules (pure)", () => {
  test("edit rules", () => {
    assert.equal(editBlockReason({ status: "DRAFT", archived: false, deadlinePassed: false }), null);
    assert.equal(editBlockReason({ status: "PUBLISHED", archived: false, deadlinePassed: false }), null);
    assert.ok(editBlockReason({ status: "PUBLISHED", archived: false, deadlinePassed: true }));
    assert.ok(editBlockReason({ status: "CLOSED", archived: false, deadlinePassed: true }));
    assert.ok(editBlockReason({ status: "AWARDED", archived: false, deadlinePassed: true }));
    assert.ok(editBlockReason({ status: "CANCELLED", archived: false, deadlinePassed: false }));
    assert.ok(editBlockReason({ status: "DRAFT", archived: true, deadlinePassed: false }));
  });
});
