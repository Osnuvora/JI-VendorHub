import type { Metadata } from "next";

import { PageHeader } from "@/components/shared/page-header";
import { VendorProfileForm } from "@/components/vendors/vendor-profile-form";
import { requireVendor } from "@/lib/auth/dal";
import { getOwnVendorProfile } from "@/server/vendors/queries";

export const metadata: Metadata = { title: "Business profile" };

export default async function VendorProfilePage() {
  const vendor = await requireVendor();
  const profile = await getOwnVendorProfile(vendor.vendorProfileId);

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title="Business profile"
        description="Keep your contact details current so the procurement office can reach you."
      />
      <VendorProfileForm
        mode="self"
        categoryNames={profile.categories.map((c) => c.category.name)}
        defaults={{
          businessName: profile.businessName,
          contactPerson: profile.contactPerson,
          email: profile.user.email,
          phone: profile.phone,
          address: profile.address,
          city: profile.city,
          ntn: profile.ntn ?? "",
          description: profile.description,
          categoryIds: profile.categories.map((c) => c.category.id),
        }}
      />
    </div>
  );
}
