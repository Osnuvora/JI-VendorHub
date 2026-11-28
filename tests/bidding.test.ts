/**
 * Phase 2 service-level tests (sealed bidding).
 *
 *   npm test
 *
 * Runs against the database in DATABASE_URL and CREATES TEST DATA there, so it
 * refuses to run against a Neon (production) host. Use a throwaway database,
 * e.g. `npx prisma dev` (see README → Testing).
 */
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { after, before, describe, test } from "node:test";

import { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { bidFormSchema, type BidFormValues } from "@/lib/validations/bid";
import { getBidComparison } from "@/server/bids/admin-queries";
import { DEADLINE_PASSED_MESSAGE, submitBid, type BidSubmitter } from "@/server/bids/submission";
import { getVendorTenderDetail, listVendorTenders } from "@/server/bids/vendor-queries";
import { closeDueTenders } from "@/server/tenders/closure-core";

if (/neon\.tech/i.test(process.env.DATABASE_URL ?? "") && process.env.ALLOW_TESTS_ON_NEON !== "1") {
  console.error("Refusing to run tests against a Neon database. Point DATABASE_URL at a throwaway test database.");
  process.exit(1);
}

const tag = randomBytes(4).toString("hex");
const HOUR = 3600_000;

type Vendor = BidSubmitter & { name: string };
let adminId = "";
let categoryId = "";
let alpha: Vendor; // approved, bids
let beta: Vendor; // approved, bids (competitor)
let gamma: Vendor; // approved, never invited (open access), bids
let delta: Vendor; // approved, then suspended
let pending: Vendor; // PENDING — no access
let rejected: Vendor; // REJECTED — no access
let legacy: Vendor; // approved, has a WITHDRAWN legacy invitation — must not be blocked
let tenderId = "";

const bid = (over: Partial<BidFormValues> = {}): BidFormValues =>
  bidFormSchema.parse({
    totalPrice: "125000.50",
    materialDescription: "13 oz frontlit flex with UV-resistant inks",
    brandSpecification: "",
    deliveryDays: "7",
    priceValidityDays: "30",
    notes: "",
    ...over,
  });

async function makeVendor(label: string, status: "APPROVED" | "SUSPENDED" | "PENDING" | "REJECTED" = "APPROVED"): Promise<Vendor> {
  const user = await db.user.create({
    data: {
      email: `${label}.${tag}@test.local`,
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
          status,
          categories: { create: { categoryId } },
        },
      },
    },
    select: { id: true, vendorProfile: { select: { id: true, businessName: true } } },
  });
  return { userId: user.id, vendorProfileId: user.vendorProfile!.id, name: user.vendorProfile!.businessName };
}

async function makeTender(deadlineMs: number, over: Partial<{ status: "DRAFT" | "PUBLISHED"; publicationDate: Date }> = {}) {
  const t = await db.tender.create({
    data: {
      referenceNumber: `T-${tag}-${randomBytes(3).toString("hex")}`.toUpperCase(),
      title: `Test tender ${tag}`,
      description: "Automated test tender",
      categoryId,
      specifications: "Test specifications",
      quantity: new Prisma.Decimal("100"),
      unit: "sq ft",
      deliveryLocation: "Karachi",
      requiredDeliveryDate: new Date(Date.now() + 30 * 24 * HOUR),
      bidDeadline: new Date(Date.now() + deadlineMs),
      status: over.status ?? "PUBLISHED",
      publishedAt: (over.status ?? "PUBLISHED") === "PUBLISHED" ? new Date() : null,
      publicationDate: over.publicationDate ?? null,
      createdById: adminId,
    },
    select: { id: true },
  });
  return t.id;
}

/** Move a tender's deadline into the past, bypassing the app (test-only). */
async function expire(id: string) {
  await db.$executeRaw`UPDATE "Tender" SET "bidDeadline" = (now() AT TIME ZONE 'UTC') - interval '1 second' WHERE "id" = ${id}`;
}

before(async () => {
  const admin = await db.user.create({
    data: { email: `admin.${tag}@test.local`, name: "Test Admin", passwordHash: "test-only", role: "ADMIN" },
    select: { id: true },
  });
  adminId = admin.id;
  const category = await db.serviceCategory.create({ data: { name: `Test cat ${tag}`, slug: `test-cat-${tag}` }, select: { id: true } });
  categoryId = category.id;
  alpha = await makeVendor("Alpha");
  beta = await makeVendor("Beta");
  gamma = await makeVendor("Gamma");
  delta = await makeVendor("Delta");
  pending = await makeVendor("Pending", "PENDING");
  rejected = await makeVendor("Rejected", "REJECTED");
  legacy = await makeVendor("Legacy");
  // No invitations: every approved vendor has access.
  tenderId = await makeTender(HOUR);
  // Legacy data: a withdrawn invitation from the old model must not block access.
  await db.tenderInvitation.create({
    data: { tenderId, vendorId: legacy.vendorProfileId, invitedById: adminId, status: "WITHDRAWN", withdrawnAt: new Date() },
  });
});

after(async () => {
  await db.$disconnect();
});

describe("price validation", () => {
  const invalid = ["-100", "0", "0.00", "12.345", "abc", "10000000000", "1e5", ""];
  for (const value of invalid) {
    test(`rejects total price "${value}"`, () => {
      const parsed = bidFormSchema.safeParse({ ...bid(), totalPrice: value });
      assert.equal(parsed.success, false);
    });
  }
  test("accepts grouped input and keeps exact decimals", () => {
    const parsed = bidFormSchema.parse({ ...bid(), totalPrice: "1,25,000.5" });
    assert.equal(parsed.totalPrice, "125000.5");
  });
  test("rejects out-of-range delivery and validity", () => {
    assert.equal(bidFormSchema.safeParse({ ...bid(), deliveryDays: "0" }).success, false);
    assert.equal(bidFormSchema.safeParse({ ...bid(), priceValidityDays: "366" }).success, false);
    assert.equal(bidFormSchema.safeParse({ ...bid(), deliveryDays: "2.5" }).success, false);
  });
});

describe("bid submission and revision", () => {
  test("valid bid is submitted as version 1 with server timestamp", async () => {
    const before = Date.now();
    const r = await submitBid(alpha, tenderId, bid());
    assert.equal(r.versionNumber, 1);
    assert.equal(r.revised, false);
    assert.ok(Math.abs(r.submittedAt.getTime() - before) < 60_000, "timestamp comes from the database clock");
    const stored = await db.bidVersion.findFirstOrThrow({ where: { bid: { tenderId, vendorId: alpha.vendorProfileId } } });
    assert.equal(stored.totalPrice.toFixed(2), "125000.50");
    const b = await db.bid.findFirstOrThrow({ where: { tenderId, vendorId: alpha.vendorProfileId } });
    assert.equal(b.invitationId, null, "no invitation required");
  });

  test("revision creates version 2 and leaves version 1 unchanged", async () => {
    const v1Before = await db.bidVersion.findFirstOrThrow({ where: { bid: { tenderId, vendorId: alpha.vendorProfileId }, versionNumber: 1 } });
    const r = await submitBid(alpha, tenderId, bid({ totalPrice: "119999.99", deliveryDays: "5" }));
    assert.equal(r.versionNumber, 2);
    assert.equal(r.revised, true);
    const v1After = await db.bidVersion.findFirstOrThrow({ where: { id: v1Before.id } });
    assert.deepEqual(v1After, v1Before);
    const b = await db.bid.findFirstOrThrow({ where: { tenderId, vendorId: alpha.vendorProfileId }, include: { currentVersion: true } });
    assert.equal(b.versionCount, 2);
    assert.equal(b.currentVersion?.totalPrice.toFixed(2), "119999.99");
  });

  test("database rejects UPDATE and DELETE of a bid version", async () => {
    const v = await db.bidVersion.findFirstOrThrow({ where: { bid: { tenderId, vendorId: alpha.vendorProfileId }, versionNumber: 1 } });
    await assert.rejects(db.bidVersion.update({ where: { id: v.id }, data: { notes: "tampered" } }), /immutable/i);
    await assert.rejects(db.$executeRaw`UPDATE "BidVersion" SET "totalPrice" = 1 WHERE "id" = ${v.id}`, /immutable/i);
    await assert.rejects(db.$executeRaw`DELETE FROM "BidVersion" WHERE "id" = ${v.id}`, /immutable/i);
  });

  test("concurrent submissions produce consecutive, unique versions", async () => {
    const results = await Promise.allSettled(
      Array.from({ length: 6 }, (_, i) => submitBid(alpha, tenderId, bid({ totalPrice: `${110000 + i}` }))),
    );
    const ok = results.filter((r): r is PromiseFulfilledResult<Awaited<ReturnType<typeof submitBid>>> => r.status === "fulfilled");
    assert.ok(ok.length >= 1);
    const versions = await db.bidVersion.findMany({
      where: { bid: { tenderId, vendorId: alpha.vendorProfileId } },
      orderBy: { versionNumber: "asc" },
      select: { versionNumber: true, id: true },
    });
    assert.deepEqual(versions.map((v) => v.versionNumber), versions.map((_, i) => i + 1), "no gaps or duplicates");
    const b = await db.bid.findFirstOrThrow({ where: { tenderId, vendorId: alpha.vendorProfileId } });
    assert.equal(b.versionCount, versions.length);
    assert.equal(b.currentVersionId, versions.at(-1)!.id, "current points to latest version");
  });

  test("competitor bid", async () => {
    const r = await submitBid(beta, tenderId, bid({ totalPrice: "98765.43", deliveryDays: "12" }));
    assert.equal(r.versionNumber, 1);
  });

  test("approved vendor without any invitation can bid", async () => {
    const r = await submitBid(gamma, tenderId, bid({ totalPrice: "130000" }));
    assert.equal(r.versionNumber, 1);
  });

  test("legacy withdrawn invitation does not block an approved vendor", async () => {
    const r = await submitBid(legacy, tenderId, bid({ totalPrice: "140000" }));
    assert.equal(r.versionNumber, 1);
  });

  test("pending and rejected vendors cannot bid", async () => {
    await assert.rejects(submitBid(pending, tenderId, bid()), /Only approved vendors/);
    await assert.rejects(submitBid(rejected, tenderId, bid()), /Only approved vendors/);
  });

  test("inactive user account cannot bid", async () => {
    const v = await makeVendor("Inactive");
    await db.user.update({ where: { id: v.userId }, data: { isActive: false } });
    await assert.rejects(submitBid(v, tenderId, bid()), /Only approved vendors/);
  });

  test("draft and not-yet-published tenders are not available", async () => {
    const draft = await makeTender(HOUR, { status: "DRAFT" });
    await assert.rejects(submitBid(alpha, draft, bid()), /not available to your account/);
    const scheduled = await makeTender(2 * HOUR, { publicationDate: new Date(Date.now() + HOUR) });
    await assert.rejects(submitBid(alpha, scheduled, bid()), /not available to your account/);
    assert.equal(await getVendorTenderDetail(alpha.vendorProfileId, draft), null);
    assert.equal(await getVendorTenderDetail(alpha.vendorProfileId, scheduled), null);
    const list = await listVendorTenders(alpha.vendorProfileId);
    assert.equal(list.some((t) => t.tenderId === draft || t.tenderId === scheduled), false);
  });

  test("suspended vendor cannot bid", async () => {
    await db.vendorProfile.update({ where: { id: delta.vendorProfileId }, data: { status: "SUSPENDED" } });
    await assert.rejects(submitBid(delta, tenderId, bid()), /Only approved vendors/);
  });

  test("vendor cannot bid with another vendor's profile id", async () => {
    await assert.rejects(submitBid({ userId: gamma.userId, vendorProfileId: alpha.vendorProfileId }, tenderId, bid()), /Only approved vendors/);
  });
});

describe("vendor anonymity (DTOs)", () => {
  test("vendor tender detail contains only the caller's own bid", async () => {
    const dto = await getVendorTenderDetail(alpha.vendorProfileId, tenderId);
    assert.ok(dto);
    const json = JSON.stringify(dto);
    assert.ok(!json.includes(beta.name), "no competitor name");
    assert.ok(!json.includes(beta.vendorProfileId), "no competitor id");
    assert.ok(!json.includes("98765.43"), "no competitor price");
    assert.ok(!json.includes(alpha.vendorProfileId), "no internal vendor ids at all");
    const betaBid = await db.bid.findFirstOrThrow({ where: { tenderId, vendorId: beta.vendorProfileId } });
    assert.ok(!json.includes(betaBid.id), "no competitor bid id");
    for (const key of ["evaluation", "award", "vendorId", "bidId", "invitationId"]) {
      assert.ok(!Object.keys(dto).includes(key), `no ${key} key`);
    }
  });

  test("every approved vendor sees open tenders without an invitation", async () => {
    const fresh = await makeVendor("Fresh");
    const list = await listVendorTenders(fresh.vendorProfileId);
    const item = list.find((t) => t.tenderId === tenderId);
    assert.ok(item, "open tender listed");
    assert.equal(item.bidState, "BID_NOT_SUBMITTED");
    const dto = await getVendorTenderDetail(fresh.vendorProfileId, tenderId);
    assert.equal(dto?.biddingOpen, true);
    assert.equal(dto?.bid, null, "no other vendor's bid shown");
    const json = JSON.stringify({ list, dto });
    for (const secret of [alpha.name, beta.name, gamma.name, "98765.43", "130000"]) assert.ok(!json.includes(secret), `no ${secret}`);
  });

  test("pending, rejected and suspended vendors see nothing", async () => {
    for (const v of [pending, rejected, delta]) {
      assert.deepEqual(await listVendorTenders(v.vendorProfileId), []);
      assert.equal(await getVendorTenderDetail(v.vendorProfileId, tenderId), null);
    }
  });
});

describe("deadline enforcement and closure", () => {
  test("comparison stays sealed before the deadline", async () => {
    assert.equal(await getBidComparison(tenderId, {}), null);
  });

  test("bid after the deadline is rejected by the server", async () => {
    await expire(tenderId);
    await assert.rejects(submitBid(alpha, tenderId, bid()), (e: Error) => e.message === DEADLINE_PASSED_MESSAGE);
  });

  test("database trigger rejects a version inserted after the deadline", async () => {
    const b = await db.bid.findFirstOrThrow({ where: { tenderId, vendorId: alpha.vendorProfileId } });
    await assert.rejects(
      db.bidVersion.create({
        data: {
          bidId: b.id,
          versionNumber: 999,
          totalPrice: new Prisma.Decimal("1"),
          materialDescription: "late",
          deliveryDays: 1,
          priceValidityDays: 1,
          submittedById: alpha.userId,
          submittedAt: new Date(),
        },
      }),
      /Bidding is closed/,
    );
  });

  test("closure job closes due tenders once (idempotent)", async () => {
    const first = await closeDueTenders(db);
    assert.ok(first.closed.some((t) => t.id === tenderId));
    const second = await closeDueTenders(db);
    assert.equal(second.closed.some((t) => t.id === tenderId), false);
    const t = await db.tender.findUniqueOrThrow({ where: { id: tenderId } });
    assert.equal(t.status, "CLOSED");
    assert.ok(t.closedAt);
    const audits = await db.auditLog.count({ where: { entityId: tenderId, action: "TENDER_CLOSED" } });
    assert.equal(audits, 1);
    const notes = await db.notification.count({ where: { type: "DEADLINE_PASSED", dedupeKey: { startsWith: `closed:${tenderId}:` } } });
    assert.ok(notes >= 2);
    await closeDueTenders(db);
    assert.equal(
      await db.notification.count({ where: { type: "DEADLINE_PASSED", dedupeKey: { startsWith: `closed:${tenderId}:` } } }),
      notes,
      "no duplicate notifications",
    );
  });

  test("bid on a closed tender is rejected", async () => {
    await assert.rejects(submitBid(beta, tenderId, bid()), (e: Error) => e.message === DEADLINE_PASSED_MESSAGE);
  });

  test("after closure the comparison is unsealed with the lowest price flagged", async () => {
    const rows = await getBidComparison(tenderId, { sort: "price" });
    assert.ok(rows);
    assert.equal(rows.length, 4, "alpha, beta, gamma and legacy bid");
    assert.equal(rows[0].vendor.id, beta.vendorProfileId);
    assert.equal(rows[0].isLowest, true);
    assert.equal(rows[0].totalPrice, "98765.43");
    assert.equal(rows[0].unitPrice, "987.65");
    assert.equal(rows[1].isLowest, false);
    const byDelivery = await getBidComparison(tenderId, { sort: "delivery", dir: "desc" });
    assert.equal(byDelivery![0].deliveryDays, 12);
  });

  test("vendor sees closed status but still no competitor data", async () => {
    const dto = await getVendorTenderDetail(alpha.vendorProfileId, tenderId);
    assert.equal(dto?.tenderStatus, "CLOSED");
    assert.equal(dto?.biddingOpen, false);
    assert.ok(!JSON.stringify(dto).includes("98765.43"));
  });

  test("bid on a cancelled tender is rejected", async () => {
    const other = await makeTender(HOUR);
    await db.tender.update({ where: { id: other }, data: { status: "CANCELLED", cancelledAt: new Date(), cancellationReason: "test" } });
    await assert.rejects(submitBid(alpha, other, bid()), /cancelled/);
    // Cancelled tenders are no longer visible to vendors at all.
    assert.equal(await getVendorTenderDetail(alpha.vendorProfileId, other), null);
    assert.ok(!(await listVendorTenders(alpha.vendorProfileId)).some((t) => t.tenderId === other));
  });

  test("deadline exactly now is rejected", async () => {
    const other = await makeTender(HOUR);
    await db.$executeRaw`UPDATE "Tender" SET "bidDeadline" = date_trunc('milliseconds', now() AT TIME ZONE 'UTC') WHERE "id" = ${other}`;
    await assert.rejects(submitBid(alpha, other, bid()), (e: Error) => e.message === DEADLINE_PASSED_MESSAGE);
  });
});
