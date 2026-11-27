-- CreateEnum
CREATE TYPE "WorkOrderStatus" AS ENUM ('ISSUED', 'ACCEPTED', 'DECLINED', 'IN_PROGRESS', 'COMPLETION_SUBMITTED', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "WorkUpdateKind" AS ENUM ('PROGRESS', 'COMPLETION');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "NotificationType" ADD VALUE 'WORK_ORDER_ISSUED';
ALTER TYPE "NotificationType" ADD VALUE 'WORK_ORDER_CANCELLED';
ALTER TYPE "NotificationType" ADD VALUE 'WORK_ORDER_RESPONSE';
ALTER TYPE "NotificationType" ADD VALUE 'WORK_PROGRESS';
ALTER TYPE "NotificationType" ADD VALUE 'COMPLETION_SUBMITTED';
ALTER TYPE "NotificationType" ADD VALUE 'COMPLETION_ACCEPTED';
ALTER TYPE "NotificationType" ADD VALUE 'COMPLETION_REJECTED';
ALTER TYPE "NotificationType" ADD VALUE 'RATING_RECEIVED';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "AuditAction" ADD VALUE 'WORK_ORDER_CREATED';
ALTER TYPE "AuditAction" ADD VALUE 'WORK_ORDER_ACCEPTED';
ALTER TYPE "AuditAction" ADD VALUE 'WORK_ORDER_DECLINED';
ALTER TYPE "AuditAction" ADD VALUE 'WORK_PROGRESS_UPDATED';
ALTER TYPE "AuditAction" ADD VALUE 'WORK_COMPLETION_SUBMITTED';
ALTER TYPE "AuditAction" ADD VALUE 'WORK_COMPLETION_VERIFIED';
ALTER TYPE "AuditAction" ADD VALUE 'WORK_COMPLETION_REJECTED';
ALTER TYPE "AuditAction" ADD VALUE 'VENDOR_RATED';
ALTER TYPE "AuditAction" ADD VALUE 'WORK_ORDER_CANCELLED';

-- CreateTable
CREATE TABLE "WorkOrder" (
    "id" TEXT NOT NULL,
    "workOrderNumber" TEXT NOT NULL,
    "awardId" TEXT NOT NULL,
    "tenderId" TEXT NOT NULL,
    "vendorId" TEXT NOT NULL,
    "bidVersionId" TEXT NOT NULL,
    "status" "WorkOrderStatus" NOT NULL DEFAULT 'ISSUED',
    "tenderReference" TEXT NOT NULL,
    "tenderTitle" TEXT NOT NULL,
    "awardedPrice" DECIMAL(14,2) NOT NULL,
    "materialSpecification" TEXT NOT NULL,
    "brandSpecification" TEXT,
    "tenderSpecifications" TEXT NOT NULL,
    "quantity" DECIMAL(12,2) NOT NULL,
    "unit" TEXT NOT NULL,
    "deliveryLocation" TEXT NOT NULL,
    "deliveryDays" INTEGER NOT NULL,
    "requiredCompletionDate" DATE NOT NULL,
    "workInstructions" TEXT NOT NULL,
    "adminNotes" TEXT,
    "progressPercent" INTEGER NOT NULL DEFAULT 0,
    "estimatedCompletionDate" DATE,
    "acceptedAt" TIMESTAMP(3),
    "declinedAt" TIMESTAMP(3),
    "declineReason" TEXT,
    "completionSubmittedAt" TIMESTAMP(3),
    "completionDate" DATE,
    "completionNotes" TEXT,
    "completionRejectedAt" TIMESTAMP(3),
    "completionRejectionReason" TEXT,
    "completedAt" TIMESTAMP(3),
    "verifiedById" TEXT,
    "cancelledAt" TIMESTAMP(3),
    "cancellationReason" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WorkOrder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkProgressUpdate" (
    "id" TEXT NOT NULL,
    "workOrderId" TEXT NOT NULL,
    "kind" "WorkUpdateKind" NOT NULL,
    "progressPercent" INTEGER NOT NULL,
    "description" TEXT NOT NULL,
    "estimatedCompletionDate" DATE,
    "completionDate" DATE,
    "submittedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WorkProgressUpdate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkOrderDocument" (
    "id" TEXT NOT NULL,
    "workOrderId" TEXT NOT NULL,
    "updateId" TEXT,
    "originalName" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "uploadedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WorkOrderDocument_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VendorRating" (
    "id" TEXT NOT NULL,
    "workOrderId" TEXT NOT NULL,
    "vendorId" TEXT NOT NULL,
    "qualityScore" INTEGER NOT NULL,
    "timelinessScore" INTEGER NOT NULL,
    "communicationScore" INTEGER NOT NULL,
    "comment" TEXT,
    "ratedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VendorRating_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "WorkOrder_workOrderNumber_key" ON "WorkOrder"("workOrderNumber");

-- CreateIndex
CREATE UNIQUE INDEX "WorkOrder_awardId_key" ON "WorkOrder"("awardId");

-- CreateIndex
CREATE INDEX "WorkOrder_vendorId_status_idx" ON "WorkOrder"("vendorId", "status");

-- CreateIndex
CREATE INDEX "WorkOrder_status_idx" ON "WorkOrder"("status");

-- CreateIndex
CREATE INDEX "WorkOrder_createdAt_idx" ON "WorkOrder"("createdAt");

-- CreateIndex
CREATE INDEX "WorkProgressUpdate_workOrderId_createdAt_idx" ON "WorkProgressUpdate"("workOrderId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "WorkOrderDocument_storageKey_key" ON "WorkOrderDocument"("storageKey");

-- CreateIndex
CREATE INDEX "WorkOrderDocument_workOrderId_idx" ON "WorkOrderDocument"("workOrderId");

-- CreateIndex
CREATE INDEX "WorkOrderDocument_updateId_idx" ON "WorkOrderDocument"("updateId");

-- CreateIndex
CREATE UNIQUE INDEX "VendorRating_workOrderId_key" ON "VendorRating"("workOrderId");

-- CreateIndex
CREATE INDEX "VendorRating_vendorId_idx" ON "VendorRating"("vendorId");

-- AddForeignKey
ALTER TABLE "WorkOrder" ADD CONSTRAINT "WorkOrder_awardId_fkey" FOREIGN KEY ("awardId") REFERENCES "TenderAward"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkOrder" ADD CONSTRAINT "WorkOrder_tenderId_fkey" FOREIGN KEY ("tenderId") REFERENCES "Tender"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkOrder" ADD CONSTRAINT "WorkOrder_vendorId_fkey" FOREIGN KEY ("vendorId") REFERENCES "VendorProfile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkOrder" ADD CONSTRAINT "WorkOrder_bidVersionId_fkey" FOREIGN KEY ("bidVersionId") REFERENCES "BidVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkOrder" ADD CONSTRAINT "WorkOrder_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkOrder" ADD CONSTRAINT "WorkOrder_verifiedById_fkey" FOREIGN KEY ("verifiedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkProgressUpdate" ADD CONSTRAINT "WorkProgressUpdate_workOrderId_fkey" FOREIGN KEY ("workOrderId") REFERENCES "WorkOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkProgressUpdate" ADD CONSTRAINT "WorkProgressUpdate_submittedById_fkey" FOREIGN KEY ("submittedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkOrderDocument" ADD CONSTRAINT "WorkOrderDocument_workOrderId_fkey" FOREIGN KEY ("workOrderId") REFERENCES "WorkOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkOrderDocument" ADD CONSTRAINT "WorkOrderDocument_updateId_fkey" FOREIGN KEY ("updateId") REFERENCES "WorkProgressUpdate"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkOrderDocument" ADD CONSTRAINT "WorkOrderDocument_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VendorRating" ADD CONSTRAINT "VendorRating_workOrderId_fkey" FOREIGN KEY ("workOrderId") REFERENCES "WorkOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VendorRating" ADD CONSTRAINT "VendorRating_vendorId_fkey" FOREIGN KEY ("vendorId") REFERENCES "VendorProfile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VendorRating" ADD CONSTRAINT "VendorRating_ratedById_fkey" FOREIGN KEY ("ratedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ---------------------------------------------------------------------------
-- Hand-written integrity rules (Phase 3)
-- ---------------------------------------------------------------------------

ALTER TABLE "WorkOrder" ADD CONSTRAINT "WorkOrder_awardedPrice_positive" CHECK ("awardedPrice" > 0);
ALTER TABLE "WorkOrder" ADD CONSTRAINT "WorkOrder_progress_range" CHECK ("progressPercent" BETWEEN 0 AND 100);
ALTER TABLE "WorkProgressUpdate" ADD CONSTRAINT "WorkProgressUpdate_progress_range" CHECK ("progressPercent" BETWEEN 0 AND 100);
ALTER TABLE "VendorRating" ADD CONSTRAINT "VendorRating_scores_range" CHECK (
  "qualityScore" BETWEEN 1 AND 5 AND "timelinessScore" BETWEEN 1 AND 5 AND "communicationScore" BETWEEN 1 AND 5
);

-- The agreed terms of a work order are a snapshot and can never change.
CREATE OR REPLACE FUNCTION "work_order_snapshot_guard"() RETURNS trigger AS $$
BEGIN
  IF NEW."workOrderNumber" IS DISTINCT FROM OLD."workOrderNumber"
     OR NEW."awardId" IS DISTINCT FROM OLD."awardId"
     OR NEW."tenderId" IS DISTINCT FROM OLD."tenderId"
     OR NEW."vendorId" IS DISTINCT FROM OLD."vendorId"
     OR NEW."bidVersionId" IS DISTINCT FROM OLD."bidVersionId"
     OR NEW."tenderReference" IS DISTINCT FROM OLD."tenderReference"
     OR NEW."tenderTitle" IS DISTINCT FROM OLD."tenderTitle"
     OR NEW."awardedPrice" IS DISTINCT FROM OLD."awardedPrice"
     OR NEW."materialSpecification" IS DISTINCT FROM OLD."materialSpecification"
     OR NEW."brandSpecification" IS DISTINCT FROM OLD."brandSpecification"
     OR NEW."tenderSpecifications" IS DISTINCT FROM OLD."tenderSpecifications"
     OR NEW."quantity" IS DISTINCT FROM OLD."quantity"
     OR NEW."unit" IS DISTINCT FROM OLD."unit"
     OR NEW."deliveryLocation" IS DISTINCT FROM OLD."deliveryLocation"
     OR NEW."deliveryDays" IS DISTINCT FROM OLD."deliveryDays"
     OR NEW."requiredCompletionDate" IS DISTINCT FROM OLD."requiredCompletionDate"
     OR NEW."workInstructions" IS DISTINCT FROM OLD."workInstructions"
     OR NEW."createdById" IS DISTINCT FROM OLD."createdById" THEN
    RAISE EXCEPTION 'Work order terms are immutable' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "WorkOrder_snapshot_guard"
  BEFORE UPDATE ON "WorkOrder"
  FOR EACH ROW EXECUTE FUNCTION "work_order_snapshot_guard"();

CREATE OR REPLACE FUNCTION "work_order_no_delete"() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'Work orders cannot be deleted; cancel them instead' USING ERRCODE = 'P0001';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "WorkOrder_no_delete"
  BEFORE DELETE ON "WorkOrder"
  FOR EACH ROW EXECUTE FUNCTION "work_order_no_delete"();

-- Progress updates and ratings are append-only records.
CREATE OR REPLACE FUNCTION "append_only_record"() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION '% records are append-only (% rejected)', TG_TABLE_NAME, TG_OP USING ERRCODE = 'P0001';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "WorkProgressUpdate_append_only"
  BEFORE UPDATE OR DELETE ON "WorkProgressUpdate"
  FOR EACH ROW EXECUTE FUNCTION "append_only_record"();

CREATE TRIGGER "VendorRating_append_only"
  BEFORE UPDATE OR DELETE ON "VendorRating"
  FOR EACH ROW EXECUTE FUNCTION "append_only_record"();
