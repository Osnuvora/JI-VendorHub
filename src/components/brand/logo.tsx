import { cn } from "@/lib/utils";

/** Brand mark: a stylised document stack with a seal, in deep green and gold. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true" className={cn("size-8", className)}>
      <rect width="32" height="32" rx="8" className="fill-primary" />
      <path d="M10 9.5h9.5l3 3V22a1.5 1.5 0 0 1-1.5 1.5H10A1.5 1.5 0 0 1 8.5 22V11A1.5 1.5 0 0 1 10 9.5Z" fill="white" fillOpacity="0.95" />
      <path d="M11.5 14h7M11.5 17h5" stroke="oklch(0.42 0.085 160)" strokeWidth="1.4" strokeLinecap="round" />
      <circle cx="21" cy="21" r="4" className="fill-gold" stroke="oklch(0.42 0.085 160)" strokeWidth="1.2" />
      <path d="m19.4 21 1.1 1.1 2.1-2.2" stroke="oklch(0.3 0.06 160)" strokeWidth="1.3" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Logo({
  className,
  tone = "default",
}: {
  className?: string;
  tone?: "default" | "inverse";
}) {
  return (
    <div className={cn("flex items-center gap-2.5", className)}>
      <LogoMark />
      <div className="leading-none">
        <div className={cn("text-[0.95rem] font-semibold tracking-tight", tone === "inverse" ? "text-white" : "text-foreground")}>
          JI VendorHub
        </div>
        <div className={cn("mt-1 text-[0.7rem] font-medium tracking-wide uppercase", tone === "inverse" ? "text-sidebar-muted" : "text-muted-foreground")}>
          District Central
        </div>
      </div>
    </div>
  );
}
