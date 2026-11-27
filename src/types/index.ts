import type { InvitationStatus, TenderStatus, VendorStatus, WorkOrderStatus } from "@/generated/prisma/enums";
import type { InvitationStatusValue, TenderStatusValue, VendorStatusValue, WorkOrderStatusValue } from "@/lib/constants";

export type FieldErrors = Record<string, string[] | undefined>;

/** Result returned by Server Actions to client forms. */
export type ActionResult =
  | { ok: true; message?: string }
  | { ok: false; error: string; fieldErrors?: FieldErrors };

// Compile-time guarantee that the client-safe constants match the Prisma enums.
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
type Assert<T extends true> = T;
export type _VendorStatusInSync = Assert<Same<VendorStatus, VendorStatusValue>>;
export type _TenderStatusInSync = Assert<Same<TenderStatus, TenderStatusValue>>;
export type _InvitationStatusInSync = Assert<Same<InvitationStatus, InvitationStatusValue>>;
export type _WorkOrderStatusInSync = Assert<Same<WorkOrderStatus, WorkOrderStatusValue>>;
