import type { Metadata } from "next";

import { PageHeader } from "@/components/shared/page-header";
import { DetailList, SectionCard } from "@/components/shared/section-card";
import { requireUser } from "@/lib/auth/dal";

import { ChangePasswordForm } from "./change-password-form";

export const metadata: Metadata = { title: "Account settings" };

export default async function AccountPage() {
  const user = await requireUser();

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Account settings" description="Manage your sign-in details." />
      <div className="flex flex-col gap-6">
        <SectionCard title="Account">
          <DetailList
            items={[
              { label: "Name", value: user.name },
              { label: "Role", value: user.role === "ADMIN" ? "Administrator" : "Vendor" },
              { label: "Email", value: user.email, wide: true },
            ]}
          />
        </SectionCard>
        <SectionCard title="Change password" description="Changing your password signs you out on all other devices.">
          <ChangePasswordForm />
        </SectionCard>
      </div>
    </div>
  );
}
