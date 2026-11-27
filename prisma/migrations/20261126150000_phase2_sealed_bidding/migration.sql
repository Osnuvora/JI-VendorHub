-- CreateEnum
CREATE TYPE "InvitationStatus" AS ENUM ('INVITED', 'VIEWED', 'BID_SUBMITTED', 'WITHDRAWN');

-- CreateEnum
CREATE TYPE "NotificationType" AS ENUM ('INVITATION', 'TENDER_CANCELLED', 'BID_SUBMITTED', 'BID_REVISED', 'DEADLINE_PASSED', 'AWARDED', 'NOT_SELECTED', 'TENDER_CONCLUDED');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "TenderStatus" ADD VALUE 'CLOSED';
ALTER TYPE "TenderStatus" ADD VALUE 'AWARDED';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "AuditAction" ADD VALUE 'VENDOR_INVITED';
ALTER TYPE "AuditAction" ADD VALUE 'INVITATION_WITHDRAWN';
ALTER TYPE "AuditAction" ADD VALUE 'BID_SUBMITTED';
ALTER TYPE "AuditAction" ADD VALUE 'BID_REVISED';
ALTER TYPE "AuditAction" ADD VALUE 'TENDER_CLOSED';
ALTER TYPE "AuditAction" ADD VALUE 'BID_EVALUATED';
ALTER TYPE "AuditAction" ADD VALUE 'TENDER_AWARDED';

-- AlterTable
ALTER TABLE "Tender" ADD COLUMN     "closedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "TenderInvitation" (
    "id" TEXT NOT NULL,
    "tenderId" TEXT NOT NULL,
    "vendorId" TEXT NOT NULL,
    "status" "InvitationStatus" NOT NULL DEFAULT 'INVITED',
    "invitedById" TEXT NOT NULL,
    "invitedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "viewedAt" TIMESTAMP(3),
    "withdrawnAt" TIMESTAMP(3),
    "withdrawnById" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TenderInvitation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Bid" (
    "id" TEXT NOT NULL,
    "tenderId" TEXT NOT NULL,
    "vendorId" TEXT NOT NULL,
    "invitationId" TEXT NOT NULL,
    "currentVersionId" TEXT,
    "versionCount" INTEGER NOT NULL DEFAULT 0,
    "firstSubmittedAt" TIMESTAMP(3) NOT NULL,
    "lastSubmittedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Bid_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BidVersion" (
    "id" TEXT NOT NULL,
    "bidId" TEXT NOT NULL,
    "versionNumber" INTEGER NOT NULL,
    "totalPrice" DECIMAL(14,2) NOT NULL,
    "materialDescription" TEXT NOT NULL,
    "brandSpecification" TEXT,
    "deliveryDays" INTEGER NOT NULL,
    "priceValidityDays" INTEGER NOT NULL,
    "notes" TEXT,
    "submittedById" TEXT NOT NULL,
    "submittedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BidVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BidEvaluation" (
    "id" TEXT NOT NULL,
    "bidId" TEXT NOT NULL,
    "priceScore" INTEGER NOT NULL,
    "qualityScore" INTEGER NOT NULL,
    "deliveryScore" INTEGER NOT NULL,
    "performanceScore" INTEGER,
    "notes" TEXT,
    "evaluatedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BidEvaluation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TenderAward" (
    "id" TEXT NOT NULL,
    "tenderId" TEXT NOT NULL,
    "bidId" TEXT NOT NULL,
    "bidVersionId" TEXT NOT NULL,
    "vendorId" TEXT NOT NULL,
    "note" TEXT NOT NULL,
    "awardedById" TEXT NOT NULL,
    "awardedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TenderAward_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Notification" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "type" "NotificationType" NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "href" TEXT,
    "dedupeKey" TEXT,
    "readAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TenderInvitation_vendorId_status_idx" ON "TenderInvitation"("vendorId", "status");

-- CreateIndex
CREATE INDEX "TenderInvitation_tenderId_status_idx" ON "TenderInvitation"("tenderId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "TenderInvitation_tenderId_vendorId_key" ON "TenderInvitation"("tenderId", "vendorId");

-- CreateIndex
CREATE UNIQUE INDEX "Bid_invitationId_key" ON "Bid"("invitationId");

-- CreateIndex
CREATE UNIQUE INDEX "Bid_currentVersionId_key" ON "Bid"("currentVersionId");

-- CreateIndex
CREATE INDEX "Bid_tenderId_idx" ON "Bid"("tenderId");

-- CreateIndex
CREATE UNIQUE INDEX "Bid_tenderId_vendorId_key" ON "Bid"("tenderId", "vendorId");

-- CreateIndex
CREATE UNIQUE INDEX "BidVersion_bidId_versionNumber_key" ON "BidVersion"("bidId", "versionNumber");

-- CreateIndex
CREATE UNIQUE INDEX "BidEvaluation_bidId_key" ON "BidEvaluation"("bidId");

-- CreateIndex
CREATE UNIQUE INDEX "TenderAward_tenderId_key" ON "TenderAward"("tenderId");

-- CreateIndex
CREATE UNIQUE INDEX "TenderAward_bidId_key" ON "TenderAward"("bidId");

-- CreateIndex
CREATE INDEX "TenderAward_vendorId_idx" ON "TenderAward"("vendorId");

-- CreateIndex
CREATE UNIQUE INDEX "Notification_dedupeKey_key" ON "Notification"("dedupeKey");

-- CreateIndex
CREATE INDEX "Notification_userId_createdAt_idx" ON "Notification"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "Notification_userId_readAt_idx" ON "Notification"("userId", "readAt");

-- CreateIndex
CREATE INDEX "Tender_status_bidDeadline_idx" ON "Tender"("status", "bidDeadline");

-- AddForeignKey
ALTER TABLE "TenderInvitation" ADD CONSTRAINT "TenderInvitation_tenderId_fkey" FOREIGN KEY ("tenderId") REFERENCES "Tender"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TenderInvitation" ADD CONSTRAINT "TenderInvitation_vendorId_fkey" FOREIGN KEY ("vendorId") REFERENCES "VendorProfile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TenderInvitation" ADD CONSTRAINT "TenderInvitation_invitedById_fkey" FOREIGN KEY ("invitedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TenderInvitation" ADD CONSTRAINT "TenderInvitation_withdrawnById_fkey" FOREIGN KEY ("withdrawnById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Bid" ADD CONSTRAINT "Bid_tenderId_fkey" FOREIGN KEY ("tenderId") REFERENCES "Tender"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Bid" ADD CONSTRAINT "Bid_vendorId_fkey" FOREIGN KEY ("vendorId") REFERENCES "VendorProfile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Bid" ADD CONSTRAINT "Bid_invitationId_fkey" FOREIGN KEY ("invitationId") REFERENCES "TenderInvitation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Bid" ADD CONSTRAINT "Bid_currentVersionId_fkey" FOREIGN KEY ("currentVersionId") REFERENCES "BidVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BidVersion" ADD CONSTRAINT "BidVersion_bidId_fkey" FOREIGN KEY ("bidId") REFERENCES "Bid"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BidVersion" ADD CONSTRAINT "BidVersion_submittedById_fkey" FOREIGN KEY ("submittedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BidEvaluation" ADD CONSTRAINT "BidEvaluation_bidId_fkey" FOREIGN KEY ("bidId") REFERENCES "Bid"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BidEvaluation" ADD CONSTRAINT "BidEvaluation_evaluatedById_fkey" FOREIGN KEY ("evaluatedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TenderAward" ADD CONSTRAINT "TenderAward_tenderId_fkey" FOREIGN KEY ("tenderId") REFERENCES "Tender"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TenderAward" ADD CONSTRAINT "TenderAward_bidId_fkey" FOREIGN KEY ("bidId") REFERENCES "Bid"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TenderAward" ADD CONSTRAINT "TenderAward_bidVersionId_fkey" FOREIGN KEY ("bidVersionId") REFERENCES "BidVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TenderAward" ADD CONSTRAINT "TenderAward_vendorId_fkey" FOREIGN KEY ("vendorId") REFERENCES "VendorProfile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TenderAward" ADD CONSTRAINT "TenderAward_awardedById_fkey" FOREIGN KEY ("awardedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- ---------------------------------------------------------------------------
-- Hand-written integrity rules (Phase 2)
-- ---------------------------------------------------------------------------

-- Value ranges enforced by the database as well as by the application.
ALTER TABLE "BidVersion" ADD CONSTRAINT "BidVersion_totalPrice_positive" CHECK ("totalPrice" > 0);
ALTER TABLE "BidVersion" ADD CONSTRAINT "BidVersion_deliveryDays_range" CHECK ("deliveryDays" BETWEEN 1 AND 365);
ALTER TABLE "BidVersion" ADD CONSTRAINT "BidVersion_priceValidityDays_range" CHECK ("priceValidityDays" BETWEEN 1 AND 365);
ALTER TABLE "BidVersion" ADD CONSTRAINT "BidVersion_versionNumber_positive" CHECK ("versionNumber" >= 1);
ALTER TABLE "BidEvaluation" ADD CONSTRAINT "BidEvaluation_scores_range" CHECK (
  "priceScore" BETWEEN 1 AND 5 AND "qualityScore" BETWEEN 1 AND 5 AND "deliveryScore" BETWEEN 1 AND 5
  AND ("performanceScore" IS NULL OR "performanceScore" BETWEEN 1 AND 5)
);

-- Bid versions are immutable: no UPDATE or DELETE, ever.
CREATE OR REPLACE FUNCTION "bid_version_immutable"() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'Bid versions are immutable (% rejected)', TG_OP USING ERRCODE = 'P0001';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "BidVersion_immutable"
  BEFORE UPDATE OR DELETE ON "BidVersion"
  FOR EACH ROW EXECUTE FUNCTION "bid_version_immutable"();

-- Last line of defence for the deadline: a version can only be inserted while
-- its tender is PUBLISHED and the database clock is before the bid deadline.
CREATE OR REPLACE FUNCTION "bid_version_deadline_guard"() RETURNS trigger AS $$
DECLARE
  t_status "TenderStatus";
  t_deadline TIMESTAMP(3);
BEGIN
  SELECT t."status", t."bidDeadline" INTO t_status, t_deadline
  FROM "Bid" b JOIN "Tender" t ON t."id" = b."tenderId"
  WHERE b."id" = NEW."bidId";

  IF t_status IS DISTINCT FROM 'PUBLISHED' OR t_deadline IS NULL
     OR (clock_timestamp() AT TIME ZONE 'UTC') >= t_deadline THEN
    RAISE EXCEPTION 'Bidding is closed for this tender' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "BidVersion_deadline_guard"
  BEFORE INSERT ON "BidVersion"
  FOR EACH ROW EXECUTE FUNCTION "bid_version_deadline_guard"();
