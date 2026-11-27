import { FileCheck2, ShieldCheck, Users } from "lucide-react";

import { Logo } from "@/components/brand/logo";
import { ORG_NAME } from "@/lib/constants";

const HIGHLIGHTS = [
  { icon: Users, title: "Verified vendor network", text: "Approved suppliers for printing, panaflex, fitting and events." },
  { icon: FileCheck2, title: "Transparent tenders", text: "Clear specifications, documents and deadlines in one place." },
  { icon: ShieldCheck, title: "Secure by design", text: "Every action is authorised and recorded in the audit trail." },
];

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="grid min-h-svh lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] xl:grid-cols-[520px_1fr]">
      <aside className="relative hidden overflow-hidden bg-sidebar text-sidebar-foreground lg:sticky lg:top-0 lg:flex lg:h-svh lg:flex-col lg:justify-between lg:p-10 xl:p-12">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 opacity-[0.07]"
          style={{
            backgroundImage:
              "linear-gradient(to right, white 1px, transparent 1px), linear-gradient(to bottom, white 1px, transparent 1px)",
            backgroundSize: "44px 44px",
            maskImage: "radial-gradient(ellipse at 30% 20%, black 20%, transparent 75%)",
          }}
        />
        <Logo tone="inverse" className="relative" />
        <div className="relative max-w-md">
          <p className="mb-3 text-xs font-medium tracking-[0.18em] text-sidebar-primary uppercase">Procurement portal</p>
          <h2 className="text-3xl leading-tight font-semibold text-white">
            Fair, simple and accountable procurement.
          </h2>
          <ul className="mt-10 space-y-6">
            {HIGHLIGHTS.map(({ icon: Icon, title, text }) => (
              <li key={title} className="flex gap-4">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-sidebar-accent ring-1 ring-sidebar-border">
                  <Icon className="size-[1.1rem] text-sidebar-primary" />
                </span>
                <div>
                  <p className="font-medium text-white">{title}</p>
                  <p className="mt-0.5 text-sm leading-relaxed text-sidebar-muted">{text}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-xs text-sidebar-muted">{ORG_NAME}</p>
      </aside>
      <main className="flex flex-col">{children}</main>
    </div>
  );
}
