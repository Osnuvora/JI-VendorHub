-- Tender archive support. Additive only: no existing rows or values change.

-- New audit actions.
ALTER TYPE "AuditAction" ADD VALUE 'TENDER_ARCHIVED';
ALTER TYPE "AuditAction" ADD VALUE 'TENDER_RESTORED';
ALTER TYPE "AuditAction" ADD VALUE 'TENDER_DELETED';

-- Archive marker (NULL = not archived; every existing tender stays visible as before).
ALTER TABLE "Tender" ADD COLUMN "archivedAt" TIMESTAMP(3),
ADD COLUMN "archivedById" TEXT;

CREATE INDEX "Tender_archivedAt_idx" ON "Tender"("archivedAt");

ALTER TABLE "Tender" ADD CONSTRAINT "Tender_archivedById_fkey" FOREIGN KEY ("archivedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
