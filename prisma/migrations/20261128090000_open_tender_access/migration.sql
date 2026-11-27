-- Open tender access: every approved, active vendor may bid on published, open
-- tenders without an invitation. Bids no longer need a TenderInvitation row.
-- Non-destructive: existing bids keep their invitationId; the TenderInvitation
-- table and its data are kept (read-only history).

-- AlterTable
ALTER TABLE "Bid" ALTER COLUMN "invitationId" DROP NOT NULL;
