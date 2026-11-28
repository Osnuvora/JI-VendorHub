-- Notification sent to bidders when key terms of an open tender change.
-- Additive only: no existing rows change.
ALTER TYPE "NotificationType" ADD VALUE 'TENDER_AMENDED';
