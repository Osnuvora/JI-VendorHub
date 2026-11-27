/**
 * Client-safe enum value lists. Kept in sync with prisma/schema.prisma
 * (checked at compile time against the generated enums in src/types/index.ts).
 */
export const VENDOR_STATUSES = ["PENDING", "APPROVED", "REJECTED", "SUSPENDED"] as const;
export const TENDER_STATUSES = ["DRAFT", "PUBLISHED", "CLOSED", "AWARDED", "CANCELLED"] as const;
export const INVITATION_STATUSES = ["INVITED", "VIEWED", "BID_SUBMITTED", "WITHDRAWN"] as const;
export const WORK_ORDER_STATUSES = [
  "ISSUED",
  "ACCEPTED",
  "DECLINED",
  "IN_PROGRESS",
  "COMPLETION_SUBMITTED",
  "COMPLETED",
  "CANCELLED",
] as const;

export type VendorStatusValue = (typeof VENDOR_STATUSES)[number];
export type TenderStatusValue = (typeof TENDER_STATUSES)[number];
export type InvitationStatusValue = (typeof INVITATION_STATUSES)[number];
export type WorkOrderStatusValue = (typeof WORK_ORDER_STATUSES)[number];

export const APP_NAME = "JI VendorHub";
export const APP_DISTRICT = "District Central";
export const ORG_NAME = "Jamaat-e-Islami District Central Karachi";

export const PAGE_SIZE = 20;
