import {
  Building2,
  ClipboardList,
  FileText,
  LayoutDashboard,
  Settings,
  Tags,
  UserRound,
  type LucideIcon,
} from "lucide-react";

export type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Key into the badges map passed to the shell (e.g. pending count). */
  badgeKey?: string;
  exact?: boolean;
};

export type NavSection = { title?: string; items: NavItem[] };

export const ADMIN_NAV: NavSection[] = [
  {
    items: [
      { href: "/admin", label: "Dashboard", icon: LayoutDashboard, exact: true },
      { href: "/admin/vendors", label: "Vendors", icon: Building2, badgeKey: "pendingVendors" },
      { href: "/admin/tenders", label: "Tenders", icon: FileText },
      { href: "/admin/work-orders", label: "Work orders", icon: ClipboardList, badgeKey: "completionSubmitted" },
    ],
  },
  {
    title: "Configuration",
    items: [{ href: "/admin/categories", label: "Service categories", icon: Tags }],
  },
];

export const VENDOR_NAV: NavSection[] = [
  {
    items: [
      { href: "/vendor", label: "Dashboard", icon: LayoutDashboard, exact: true },
      { href: "/vendor/tenders", label: "My tenders", icon: FileText },
      { href: "/vendor/work-orders", label: "Work orders", icon: ClipboardList, badgeKey: "workOrdersToAccept" },
      { href: "/vendor/profile", label: "Business profile", icon: UserRound },
    ],
  },
];

export const ACCOUNT_NAV_ITEM: NavItem = { href: "/account", label: "Account settings", icon: Settings };
