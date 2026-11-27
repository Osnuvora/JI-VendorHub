import { z } from "zod";

import { VENDOR_STATUSES } from "@/lib/constants";
import {
  categoryIdsField,
  emailField,
  ntnField,
  phoneField,
  text,
} from "@/lib/validations/common";

/** Fields a vendor may change on their own profile. */
export const vendorSelfUpdateSchema = z.object({
  contactPerson: text("Contact person", 80, 2),
  phone: phoneField,
  address: text("Business address", 300, 5),
  city: text("City", 60, 2),
  ntn: ntnField,
  description: text("Business description", 2000, 20),
});
export type VendorSelfUpdateInput = z.infer<typeof vendorSelfUpdateSchema>;

/** Fields an admin may change on any vendor. */
export const vendorAdminUpdateSchema = vendorSelfUpdateSchema.extend({
  businessName: text("Business name", 120, 2),
  email: emailField,
  categoryIds: categoryIdsField,
});
export type VendorAdminUpdateInput = z.infer<typeof vendorAdminUpdateSchema>;

export const VENDOR_STATUS_ACTIONS = ["approve", "reject", "suspend", "reactivate"] as const;
export type VendorStatusAction = (typeof VENDOR_STATUS_ACTIONS)[number];

export const vendorStatusActionSchema = z
  .object({
    action: z.enum(VENDOR_STATUS_ACTIONS),
    reason: z.string().trim().max(500, "Reason must be at most 500 characters."),
  })
  .refine((v) => !(v.action === "reject" || v.action === "suspend") || v.reason.length >= 5, {
    path: ["reason"],
    message: "Please give a short reason (at least 5 characters). The vendor will see it.",
  });

export const vendorListQuerySchema = z.object({
  q: z.string().trim().max(100).optional().catch(undefined),
  status: z.enum(VENDOR_STATUSES).optional().catch(undefined),
  page: z.coerce.number().int().min(1).max(10_000).optional().catch(undefined),
});
