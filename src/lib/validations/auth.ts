import { z } from "zod";

import {
  categoryIdsField,
  emailField,
  newPasswordField,
  ntnField,
  phoneField,
  text,
} from "@/lib/validations/common";

export const loginSchema = z.object({
  email: emailField,
  password: z.string().min(1, "Password is required.").max(128),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const vendorRegistrationSchema = z
  .object({
    businessName: text("Business name", 120, 2),
    contactPerson: text("Contact person", 80, 2),
    email: emailField,
    phone: phoneField,
    address: text("Business address", 300, 5),
    city: text("City", 60, 2),
    ntn: ntnField,
    description: text("Business description", 2000, 20),
    categoryIds: categoryIdsField,
    password: newPasswordField,
    confirmPassword: z.string().min(1, "Please confirm your password."),
  })
  .refine((v) => v.password === v.confirmPassword, {
    path: ["confirmPassword"],
    message: "Passwords do not match.",
  });
export type VendorRegistrationInput = z.infer<typeof vendorRegistrationSchema>;

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "Current password is required.").max(128),
    newPassword: newPasswordField,
    confirmPassword: z.string().min(1, "Please confirm your new password."),
  })
  .refine((v) => v.newPassword === v.confirmPassword, {
    path: ["confirmPassword"],
    message: "Passwords do not match.",
  })
  .refine((v) => v.newPassword !== v.currentPassword, {
    path: ["newPassword"],
    message: "New password must be different from the current password.",
  });
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
