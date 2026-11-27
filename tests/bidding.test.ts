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
import { getVendorTenderDetail, listVendorInvitedTenders } from "@/server/bids/vendor-queries";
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
let alpha: Vendor; // invited, bids
let beta: Vendor; // invited, bids (competitor)
let gamma: Vendor; // never invited
let delta: Vendor; // invited, then suspended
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

async function makeVendor(label: string, status: "APPROVED" | "SUSPENDED" = "APPROVED"): Promise<Vendor> {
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

async function makeTender(deadlineMs: number, invite: Vendor[]) {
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
      status: "PUBLISHED",
      publishedAt: new Date(),
      createdById: adminId,
    },
    select: { id: true },
  });
  for (const v of invite) {
    await db.tenderInvitation.create({ data: { tenderId: t.id, vendorId: v.vendorProfileId, invitedById: adminId } });
  }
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
  tenderId = await makeTender(HOUR, [alpha, beta, delta]);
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
    const inv = await db.tenderInvitation.findFirstOrThrow({ where: { tenderId, vendorId: alpha.vendorProfileId } });
    assert.equal(inv.status, "BID_SUBMITTED");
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

  test("non-invited vendor cannot bid", async () => {
    await assert.rejects(submitBid(gamma, tenderId, bid()), /not available to your account/);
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

  test("vendor list shows only own invitations", async () => {
    const list = await listVendorInvitedTenders(gamma.vendorProfileId);
    assert.equal(list.some((t) => t.tenderId === tenderId), false);
    assert.equal(await getVendorTenderDetail(gamma.vendorProfileId, tenderId), null);
  });

  test("suspended vendor loses access to the tender", async () => {
    assert.equal(await getVendorTenderDetail(delta.vendorProfileId, tenderId), null);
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
    assert.equal(rows.length, 2);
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
    const other = await makeTender(HOUR, [alpha]);
    await db.tender.update({ where: { id: other }, data: { status: "CANCELLED", cancelledAt: new Date(), cancellationReason: "test" } });
    await assert.rejects(submitBid(alpha, other, bid()), /cancelled/);
    const dto = await getVendorTenderDetail(alpha.vendorProfileId, other);
    assert.equal(dto?.bidState, "TENDER_CANCELLED");
    assert.equal(dto?.documents.length, 0);
  });

  test("deadline exactly now is rejected", async () => {
    const other = await makeTender(HOUR, [alpha]);
    await db.$executeRaw`UPDATE "Tender" SET "bidDeadline" = date_trunc('milliseconds', now() AT TIME ZONE 'UTC') WHERE "id" = ${other}`;
    await assert.rejects(submitBid(alpha, other, bid()), (e: Error) => e.message === DEADLINE_PASSED_MESSAGE);
  });
});
