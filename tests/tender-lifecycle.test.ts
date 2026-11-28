/**
 * Tender archive / delete and vendor visibility of cancelled and archived
 * tenders. Service-level tests against DATABASE_URL (never Neon).
 */
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { after, before, describe, test } from "node:test";

import { Prisma } from "@/generated/prisma/client";
import type { SessionUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { archiveBlockReason, deleteBlockReason } from "@/lib/tender-lifecycle";
import { bidFormSchema } from "@/lib/validations/bid";
import { submitBid, type BidSubmitter } from "@/server/bids/submission";
import { getVendorBiddingSummary, getVendorTenderDetail, listVendorTenders } from "@/server/bids/vendor-queries";
import { findDownloadableDocument } from "@/server/documents/service";
import { closeDueTenders } from "@/server/tenders/closure-core";
import { archiveTender, deleteTender, restoreTender } from "@/server/tenders/lifecycle";
import { cancelWorkOrder, createWorkOrder } from "@/server/work-orders/service";

if (/neon\.tech/i.test(process.env.DATABASE_URL ?? "") && process.env.ALLOW_TESTS_ON_NEON !== "1") {
  console.error("Refusing to run tests against a Neon database.");
  process.exit(1);
}

const tag = randomBytes(4).toString("hex");
const HOUR = 3600_000;

type Vendor = BidSubmitter & { name: string; session: SessionUser };
let admin = { id: "" };
let categoryId = "";
let alpha: Vendor; // bids on tenders
let beta: Vendor; // competitor
let gamma: Vendor; // approved, never bids

const bidInput = (price: string) =>
  bidFormSchema.parse({
    totalPrice: price,
    materialDescription: "Test material",
    brandSpecification: "",
    deliveryDays: "7",
    priceValidityDays: "30",
    notes: "",
  });

async function makeVendor(label: string): Promise<Vendor> {
  const user = await db.user.create({
    data: {
      email: `${label}.${tag}@lifecycle.test.local`,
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
    select: { id: true, name: true, email: true, vendorProfile: { select: { id: true, businessName: true } } },
  });
  const vendorProfileId = user.vendorProfile!.id;
  return {
    userId: user.id,
    vendorProfileId,
    name: user.vendorProfile!.businessName,
    session: { id: user.id, name: user.name, email: user.email, role: "VENDOR", vendorProfileId, vendorStatus: "APPROVED" },
  };
}

async function makeTender(status: "DRAFT" | "PUBLISHED" = "PUBLISHED") {
  const t = await db.tender.create({
    data: {
      referenceNumber: `L-${tag}-${randomBytes(3).toString("hex")}`.toUpperCase(),
      title: `Lifecycle tender ${tag}`,
      description: "Automated test tender",
      categoryId,
      specifications: "Test specifications",
      quantity: new Prisma.Decimal("10"),
      unit: "pcs",
      deliveryLocation: "Karachi",
      requiredDeliveryDate: new Date(Date.now() + 30 * 24 * HOUR),
      bidDeadline: new Date(Date.now() + HOUR),
      status,
      publishedAt: status === "PUBLISHED" ? new Date() : null,
      createdById: admin.id,
    },
    select: { id: true },
  });
  return t.id;
}

async function addDocument(tenderId: string) {
  const d = await db.tenderDocument.create({
    data: {
      tenderId,
      originalName: "spec.pdf",
      storageKey: `tests/${tag}/${randomBytes(6).toString("hex")}.pdf`,
      mimeType: "application/pdf",
      sizeBytes: 10,
      uploadedById: admin.id,
    },
    select: { id: true },
  });
  return d.id;
}

async function cancel(id: string) {
  await db.tender.update({ where: { id }, data: { status: "CANCELLED", cancelledAt: new Date(), cancellationReason: "Requirement withdrawn" } });
}

async function closeNow(id: string) {
  await db.$executeRaw`UPDATE "Tender" SET "bidDeadline" = (now() AT TIME ZONE 'UTC') - interval '1 second' WHERE "id" = ${id}`;
  await closeDueTenders(db);
}

/** Published tender with bids from alpha and beta, awarded to alpha. */
async function awardedTender() {
  const id = await makeTender();
  await submitBid(alpha, id, bidInput("1500.00"));
  await submitBid(beta, id, bidInput("1700.00"));
  await closeNow(id);
  const bid = await db.bid.findFirstOrThrow({ where: { tenderId: id, vendorId: alpha.vendorProfileId } });
  await db.tenderAward.create({
    data: { tenderId: id, bidId: bid.id, bidVersionId: bid.currentVersionId!, vendorId: alpha.vendorProfileId, note: "Test", awardedById: admin.id },
  });
  await db.tender.update({ where: { id }, data: { status: "AWARDED" } });
  return id;
}

const pktDate = (days: number) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi" }).format(new Date(Date.now() + days * 24 * HOUR));

const listedIds = async (v: Vendor) => (await listVendorTenders(v.vendorProfileId)).map((t) => t.tenderId);

before(async () => {
  const a = await db.user.create({
    data: { email: `admin.${tag}@lifecycle.test.local`, name: "Lifecycle Admin", passwordHash: "test-only", role: "ADMIN" },
    select: { id: true },
  });
  admin = { id: a.id };
  const category = await db.serviceCategory.create({ data: { name: `Lifecycle cat ${tag}`, slug: `lifecycle-cat-${tag}` }, select: { id: true } });
  categoryId = category.id;
  alpha = await makeVendor("Alpha");
  beta = await makeVendor("Beta");
  gamma = await makeVendor("Gamma");
});

after(async () => {
  await db.$disconnect();
});

describe("vendor visibility of cancelled tenders", () => {
  test("a cancelled tender is not listed, not on the dashboard and its URL is denied", async () => {
    const id = await makeTender();
    const docId = await addDocument(id);
    await submitBid(alpha, id, bidInput("1200.00"));
    assert.ok((await listedIds(alpha)).includes(id), "visible while open");

    await cancel(id);
    for (const v of [alpha, gamma]) {
      assert.ok(!(await listedIds(v)).includes(id), "cancelled tender not listed");
      assert.equal(await getVendorTenderDetail(v.vendorProfileId, id), null, "direct URL denied");
      assert.equal(await findDownloadableDocument(v.session, docId), null, "documents denied");
    }
    const summary = await getVendorBiddingSummary(alpha.vendorProfileId);
    assert.ok(!summary.items.some((i) => i.tenderId === id), "not on the vendor dashboard");
    await assert.rejects(submitBid(alpha, id, bidInput("1100.00")), /cancelled/);
  });

  test("the vendor's own bid history on a cancelled tender is preserved, not deleted", async () => {
    const id = await makeTender();
    await submitBid(alpha, id, bidInput("900.00"));
    await submitBid(alpha, id, bidInput("850.00"));
    await cancel(id);
    const bid = await db.bid.findFirstOrThrow({ where: { tenderId: id, vendorId: alpha.vendorProfileId }, select: { versionCount: true, _count: { select: { versions: true } } } });
    assert.equal(bid.versionCount, 2);
    assert.equal(bid._count.versions, 2);
  });
});

describe("archive", () => {
  test("admin can archive cancelled, draft and awarded tenders", async () => {
    const cancelled = await makeTender();
    await cancel(cancelled);
    const draft = await makeTender("DRAFT");
    const awarded = await awardedTender();
    for (const id of [cancelled, draft, awarded]) {
      await archiveTender(admin, id);
      const row = await db.tender.findUniqueOrThrow({ where: { id }, select: { archivedAt: true, archivedById: true, status: true } });
      assert.ok(row.archivedAt, "archivedAt set");
      assert.equal(row.archivedById, admin.id);
      const audit = await db.auditLog.count({ where: { entityType: "Tender", entityId: id, action: "TENDER_ARCHIVED" } });
      assert.equal(audit, 1);
    }
    // Status is kept: archiving is not a status change.
    assert.equal((await db.tender.findUniqueOrThrow({ where: { id: awarded } })).status, "AWARDED");
  });

  test("open, closed and already-archived tenders cannot be archived", async () => {
    const open = await makeTender();
    await assert.rejects(archiveTender(admin, open), /Cancel the tender first/);
    const closed = await makeTender();
    await submitBid(alpha, closed, bidInput("1000.00"));
    await closeNow(closed);
    await assert.rejects(archiveTender(admin, closed), /awaiting evaluation/);
    const draft = await makeTender("DRAFT");
    await archiveTender(admin, draft);
    await assert.rejects(archiveTender(admin, draft), /already archived/);
    await assert.rejects(archiveTender(admin, "missing-tender-id"), /not found/);
  });

  test("an awarded tender with a work order in progress cannot be archived until it is finished", async () => {
    const id = await awardedTender();
    const wo = await createWorkOrder(admin, id, { requiredCompletionDate: pktDate(10), workInstructions: "Deliver to the office.", adminNotes: "" });
    await assert.rejects(archiveTender(admin, id), /work order .* still in progress/);
    await cancelWorkOrder(admin, wo.id, "Test cancellation of the work order");
    await archiveTender(admin, id);
  });

  test("an archived tender is hidden from vendors everywhere, including past bidders", async () => {
    const id = await awardedTender();
    const docId = await addDocument(id);
    assert.ok((await listedIds(alpha)).includes(id), "winner sees it before archiving");
    assert.ok(await getVendorTenderDetail(alpha.vendorProfileId, id));

    await archiveTender(admin, id);
    for (const v of [alpha, beta, gamma]) {
      assert.ok(!(await listedIds(v)).includes(id), "not listed");
      assert.equal(await getVendorTenderDetail(v.vendorProfileId, id), null, "direct URL denied");
      assert.equal(await findDownloadableDocument(v.session, docId), null, "documents denied");
      const summary = await getVendorBiddingSummary(v.vendorProfileId);
      assert.ok(!summary.items.some((i) => i.tenderId === id), "not on the dashboard");
    }
    // Admin can still open the document and the record.
    assert.ok(await findDownloadableDocument({ ...alpha.session, id: admin.id, role: "ADMIN", vendorProfileId: null, vendorStatus: null }, docId));
    // Bids are kept.
    assert.equal(await db.bid.count({ where: { tenderId: id } }), 2);
  });

  test("an archived tender cannot receive work orders; restore brings it back", async () => {
    const id = await awardedTender();
    await archiveTender(admin, id);
    await assert.rejects(
      createWorkOrder(admin, id, { requiredCompletionDate: pktDate(10), workInstructions: "Deliver to the office.", adminNotes: "" }),
      /Restore this tender/,
    );
    await restoreTender(admin, id);
    const row = await db.tender.findUniqueOrThrow({ where: { id }, select: { archivedAt: true, archivedById: true } });
    assert.equal(row.archivedAt, null);
    assert.equal(row.archivedById, null);
    assert.ok((await listedIds(alpha)).includes(id), "winner sees it again");
    assert.equal(await db.auditLog.count({ where: { entityId: id, action: "TENDER_RESTORED" } }), 1);
    await assert.rejects(restoreTender(admin, id), /not archived/);
  });

  test("vendors never see competitor bid data on tenders they can still view", async () => {
    const id = await awardedTender();
    const dto = await getVendorTenderDetail(beta.vendorProfileId, id);
    assert.ok(dto);
    const json = JSON.stringify(dto);
    assert.ok(!json.includes("1500.00"), "winning price hidden");
    assert.ok(!json.includes(alpha.name), "winner name hidden");
    assert.equal(dto.bidState, "NOT_SELECTED");
    assert.equal(dto.bid?.current?.totalPrice, "1700.00", "own bid visible");
  });
});

describe("delete", () => {
  test("an unpublished draft without dependencies is deleted, with an audit record", async () => {
    const id = await makeTender("DRAFT");
    await addDocument(id);
    await deleteTender(admin, id);
    assert.equal(await db.tender.findUnique({ where: { id } }), null);
    assert.equal(await db.tenderDocument.count({ where: { tenderId: id } }), 0);
    const audit = await db.auditLog.findFirstOrThrow({ where: { entityId: id, action: "TENDER_DELETED" } });
    assert.equal(audit.actorId, admin.id);
  });

  test("a draft cancelled before publication can be deleted", async () => {
    const id = await makeTender("DRAFT");
    await cancel(id);
    await deleteTender(admin, id);
    assert.equal(await db.tender.findUnique({ where: { id } }), null);
  });

  test("a tender with bids cannot be deleted and archive is recommended", async () => {
    const id = await makeTender();
    await submitBid(alpha, id, bidInput("1000.00"));
    await cancel(id);
    await assert.rejects(deleteTender(admin, id), /1 bid on record .*Archive the tender instead/);
    assert.ok(await db.tender.findUnique({ where: { id } }), "tender kept");
    assert.equal(await db.bid.count({ where: { tenderId: id } }), 1, "bid kept");
  });

  test("a tender that was published (no bids) cannot be deleted", async () => {
    const id = await makeTender();
    await cancel(id);
    await assert.rejects(deleteTender(admin, id), /published to vendors .*Archive the tender instead/);
  });

  test("awarded tenders and tenders with work orders cannot be deleted, even when archived", async () => {
    const id = await awardedTender();
    const wo = await createWorkOrder(admin, id, { requiredCompletionDate: pktDate(10), workInstructions: "Deliver to the office.", adminNotes: "" });
    await assert.rejects(deleteTender(admin, id), /an award, a work order/);
    await cancelWorkOrder(admin, wo.id, "Test cancellation of the work order");
    await archiveTender(admin, id);
    await assert.rejects(deleteTender(admin, id), /cannot be deleted/);
    assert.ok(await db.workOrder.findUnique({ where: { id: wo.id } }), "work order kept");
  });

  test("a tender with legacy invitations cannot be deleted", async () => {
    const id = await makeTender("DRAFT");
    await db.tenderInvitation.create({ data: { tenderId: id, vendorId: gamma.vendorProfileId, invitedById: admin.id, status: "WITHDRAWN", withdrawnAt: new Date() } });
    await assert.rejects(deleteTender(admin, id), /vendor invitations/);
  });
});

describe("rules (pure)", () => {
  test("archive rules", () => {
    assert.equal(archiveBlockReason({ status: "DRAFT", archived: false, activeWorkOrders: 0 }), null);
    assert.equal(archiveBlockReason({ status: "CANCELLED", archived: false, activeWorkOrders: 0 }), null);
    assert.equal(archiveBlockReason({ status: "AWARDED", archived: false, activeWorkOrders: 0 }), null);
    assert.ok(archiveBlockReason({ status: "PUBLISHED", archived: false, activeWorkOrders: 0 }));
    assert.ok(archiveBlockReason({ status: "CLOSED", archived: false, activeWorkOrders: 0 }));
    assert.ok(archiveBlockReason({ status: "AWARDED", archived: false, activeWorkOrders: 1 }));
  });

  test("delete rules", () => {
    const base = { status: "DRAFT" as const, everPublished: false, bids: 0, invitations: 0, hasAward: false, workOrders: 0 };
    assert.equal(deleteBlockReason(base), null);
    assert.equal(deleteBlockReason({ ...base, status: "CANCELLED" }), null);
    assert.ok(deleteBlockReason({ ...base, status: "CANCELLED", everPublished: true }));
    assert.ok(deleteBlockReason({ ...base, status: "PUBLISHED", everPublished: true }));
    assert.ok(deleteBlockReason({ ...base, bids: 2 }));
  });
});
