import type { TenderStatusValue } from "@/lib/constants";

/*
 * Archive / delete rules for tenders. Pure functions shared by the server
 * (which enforces them inside a locked transaction) and the admin UI (which
 * only uses them to explain why an action is unavailable).
 */

/** Work-order states in which the vendor is still delivering. */
export const ACTIVE_WORK_ORDER_STATUSES = ["ISSUED", "ACCEPTED", "IN_PROGRESS", "COMPLETION_SUBMITTED"] as const;

export type ArchiveFacts = {
  status: TenderStatusValue;
  archived: boolean;
  activeWorkOrders: number;
};

/**
 * Only finished tenders can be archived: drafts, cancelled tenders and awarded
 * tenders without a work order still in progress. Open (published) and
 * closed-but-not-awarded tenders must be cancelled or awarded first, so
 * archiving can never interrupt live bidding or evaluation.
 */
export function archiveBlockReason(f: ArchiveFacts): string | null {
  if (f.archived) return "This tender is already archived.";
  if (f.status === "PUBLISHED") return "Open tenders cannot be archived. Cancel the tender first.";
  if (f.status === "CLOSED") return "This tender is awaiting evaluation. Award or cancel it before archiving.";
  if (f.status === "AWARDED" && f.activeWorkOrders > 0) {
    return "The work order for this tender is still in progress. Archive it after the work order is completed or cancelled.";
  }
  return null;
}

export type DeleteFacts = {
  status: TenderStatusValue;
  /** The tender was published at some point (vendors could see it). */
  everPublished: boolean;
  bids: number;
  invitations: number;
  hasAward: boolean;
  workOrders: number;
};

export const ARCHIVE_INSTEAD = "Archive the tender instead — it keeps the record and hides it from vendors.";

/**
 * Hard delete is only for tenders that never left the office: drafts (or
 * drafts that were cancelled) that were never published and have no bids,
 * invitations, award or work order. Anything vendors may have seen is part of
 * the procurement record and must be archived instead.
 */
export function deleteBlockReason(f: DeleteFacts): string | null {
  const deps: string[] = [];
  if (f.bids > 0) deps.push(`${f.bids} bid${f.bids === 1 ? "" : "s"}`);
  if (f.hasAward) deps.push("an award");
  if (f.workOrders > 0) deps.push("a work order");
  if (f.invitations > 0) deps.push("vendor invitations");
  if (deps.length > 0) return `This tender has ${deps.join(", ")} on record and cannot be deleted. ${ARCHIVE_INSTEAD}`;
  if (f.everPublished || (f.status !== "DRAFT" && f.status !== "CANCELLED")) {
    return `This tender was published to vendors and is part of the audit record, so it cannot be deleted. ${ARCHIVE_INSTEAD}`;
  }
  return null;
}

export type EditFacts = {
  status: TenderStatusValue;
  archived: boolean;
  /** Bid deadline has passed (by the database clock). */
  deadlinePassed: boolean;
};

/**
 * Drafts can always be edited. Published tenders only while bidding is still
 * open. Cancelled, archived, closed and awarded tenders are read-only, so an
 * edit can never touch bids under evaluation, an award or a work order.
 */
export function editBlockReason(f: EditFacts): string | null {
  if (f.archived) return "Archived tenders cannot be edited. Restore the tender first.";
  if (f.status === "CANCELLED") return "Cancelled tenders cannot be edited.";
  if (f.status === "CLOSED" || f.status === "AWARDED" || (f.status === "PUBLISHED" && f.deadlinePassed)) {
    return "Bidding has closed, so this tender can no longer be edited.";
  }
  return null;
}

/** Terms that change what vendors are bidding on. */
export const CRITICAL_TENDER_FIELDS = ["categoryId", "specifications", "quantity", "unit", "bidDeadline"] as const;

export const TENDER_FIELD_LABEL: Record<string, string> = {
  title: "Title",
  referenceNumber: "Reference number",
  description: "Description",
  categoryId: "Category",
  specifications: "Specifications",
  quantity: "Quantity",
  unit: "Unit",
  deliveryLocation: "Delivery location",
  requiredDeliveryDate: "Required delivery date",
  publicationDate: "Publication date",
  bidDeadline: "Bid deadline",
  additionalInstructions: "Additional instructions",
};

/** Field-error key the server uses to ask the admin to confirm critical changes. */
export const CONFIRM_CRITICAL_KEY = "confirmCriticalChange";
