"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { ACCOUNT_NAV_ITEM, ADMIN_NAV, VENDOR_NAV, type NavItem } from "@/components/layout/nav-config";
import { cn } from "@/lib/utils";

export type ShellRole = "ADMIN" | "VENDOR";

function isActive(pathname: string, item: NavItem) {
  return item.exact ? pathname === item.href : pathname === item.href || pathname.startsWith(`${item.href}/`);
}

export function SidebarNav({
  role,
  badges = {},
  onNavigate,
}: {
  role: ShellRole;
  badges?: Record<string, number>;
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  const sections = role === "ADMIN" ? ADMIN_NAV : VENDOR_NAV;

  const renderItem = (item: NavItem) => {
    const active = isActive(pathname, item);
    const badge = item.badgeKey ? badges[item.badgeKey] : undefined;
    const Icon = item.icon;
    return (
      <li key={item.href}>
        <Link
          href={item.href}
          onClick={onNavigate}
          aria-current={active ? "page" : undefined}
          className={cn(
            "group flex h-9 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors",
            active
              ? "bg-sidebar-accent text-sidebar-accent-foreground shadow-[inset_2px_0_0_var(--sidebar-primary)]"
              : "text-sidebar-muted hover:bg-sidebar-accent/60 hover:text-sidebar-foreground",
          )}
        >
          <Icon className={cn("size-4 shrink-0", active ? "text-sidebar-primary" : "opacity-80")} />
          <span className="truncate">{item.label}</span>
          {badge ? (
            <span className="ml-auto rounded-full bg-sidebar-primary px-1.5 py-px text-[0.7rem] font-semibold text-sidebar-primary-foreground tabular">
              {badge}
            </span>
          ) : null}
        </Link>
      </li>
    );
  };

  return (
    <nav aria-label="Main" className="flex flex-1 flex-col gap-6">
      {sections.map((section, i) => (
        <div key={section.title ?? i}>
          {section.title ? (
            <div className="mb-2 px-3 text-[0.7rem] font-medium tracking-wider text-sidebar-muted/80 uppercase">
              {section.title}
            </div>
          ) : null}
          <ul className="flex flex-col gap-0.5">{section.items.map(renderItem)}</ul>
        </div>
      ))}
      <ul className="mt-auto flex flex-col gap-0.5">{renderItem(ACCOUNT_NAV_ITEM)}</ul>
    </nav>
  );
}
