export type ProfileCompletionInput = {
  businessName: string;
  contactPerson: string;
  email: string;
  phone: string;
  address: string;
  city: string;
  ntn: string | null;
  description: string;
  categoryCount: number;
};

export type ProfileCompletionItem = { label: string; done: boolean; hint: string };

/** Profile completion checklist shown on the vendor dashboard. */
export function profileCompletion(p: ProfileCompletionInput) {
  const items: ProfileCompletionItem[] = [
    { label: "Business details", done: Boolean(p.businessName && p.city), hint: "Business name and city" },
    { label: "Contact information", done: Boolean(p.contactPerson && p.email && p.phone), hint: "Contact person, email and phone" },
    { label: "Business address", done: p.address.trim().length >= 10, hint: "A complete street address" },
    { label: "Business description", done: p.description.trim().length >= 80, hint: "At least 80 characters describing your work" },
    { label: "Service categories", done: p.categoryCount > 0, hint: "At least one service category" },
    { label: "NTN registration", done: Boolean(p.ntn), hint: "Optional, but recommended for tenders" },
  ];
  const done = items.filter((i) => i.done).length;
  return { items, done, total: items.length, percent: Math.round((done / items.length) * 100) };
}
