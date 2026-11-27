import type { WorkOrderStatusValue } from "@/lib/constants";

/** Client-safe work order rules shared by server code and UI. */

/** Statuses in which the vendor is actively working. */
export const ACTIVE_WORK_STATUSES = ["ACCEPTED", "IN_PROGRESS"] as const satisfies readonly WorkOrderStatusValue[];

/** Statuses an admin may cancel from. Completed, declined and cancelled are final. */
export const CANCELLABLE_WORK_STATUSES = [
  "ISSUED",
  "ACCEPTED",
  "IN_PROGRESS",
  "COMPLETION_SUBMITTED",
] as const satisfies readonly WorkOrderStatusValue[];

export function vendorCanRespond(status: WorkOrderStatusValue): boolean {
  return status === "ISSUED";
}

export function vendorCanReport(status: WorkOrderStatusValue): boolean {
  return status === "ACCEPTED" || status === "IN_PROGRESS";
}

export function adminCanCancel(status: WorkOrderStatusValue): boolean {
  return (CANCELLABLE_WORK_STATUSES as readonly string[]).includes(status);
}

export const RATING_CRITERIA = [
  { key: "qualityScore", label: "Work quality" },
  { key: "timelinessScore", label: "Timeliness" },
  { key: "communicationScore", label: "Communication" },
] as const;
export type RatingCriterionKey = (typeof RATING_CRITERIA)[number]["key"];

/** Maximum attachments per progress update or completion submission. */
export const MAX_FILES_PER_UPDATE = 5;
