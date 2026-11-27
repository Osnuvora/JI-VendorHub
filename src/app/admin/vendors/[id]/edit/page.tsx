import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { PageHeader } from "@/components/shared/page-header";
import { VendorStatusBadge } from "@/components/shared/status-badge";
import { VendorProfileForm } from "@/components/vendors/vendor-profile-form";
import { requireAdmin } from "@/lib/auth/dal";
import { listActiveCategories } from "@/server/categories/queries";
import { getVendorForAdmin } from "@/server/vendors/queries";

export const metadata: Metadata = { title: "Edit vendor" };

export default async function EditVendorPage({ params }: PageProps<"/admin/vendors/[id]/edit">) {
  await requireAdmin();
  const { id } = await params;
  const [vendor, active] = await Promise.all([getVendorForAdmin(id), listActiveCategories()]);
  if (!vendor) notFound();

  // Keep categories already assigned to this vendor selectable even if since deactivated.
  const assigned = vendor.categories.map((c) => c.category);
  const categories = [
    ...active,
    ...assigned.filter((c) => !active.some((a) => a.id === c.id)).map((c) => ({ id: c.id, name: `${c.name} (inactive)`, description: null })),
  ];

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        back={{ href: `/admin/vendors/${vendor.id}`, label: vendor.businessName }}
        eyebrow={<VendorStatusBadge status={vendor.status} />}
        title="Edit vendor details"
        description="Changes are recorded in the audit log."
      />
      <VendorProfileForm
        mode="admin"
        vendorId={vendor.id}
        cancelHref={`/admin/vendors/${vendor.id}`}
        categories={categories}
        defaults={{
          businessName: vendor.businessName,
          contactPerson: vendor.contactPerson,
          email: vendor.user.email,
          phone: vendor.phone,
          address: vendor.address,
          city: vendor.city,
          ntn: vendor.ntn ?? "",
          description: vendor.description,
          categoryIds: vendor.categories.map((c) => c.category.id),
        }}
      />
    </div>
  );
}
