"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { cn } from "@/lib/utils";

function parts(ms: number) {
  const total = Math.max(0, Math.floor(ms / 1000));
  return {
    days: Math.floor(total / 86400),
    hours: Math.floor((total % 86400) / 3600),
    minutes: Math.floor((total % 3600) / 60),
    seconds: total % 60,
  };
}

/**
 * Visual countdown to a deadline. Purely informational: the server rejects
 * late bids using the database clock. The offset between the server's time
 * (at render) and the browser clock is applied, so a wrong device clock
 * does not distort the display. Refreshes the page when time runs out.
 */
export function Countdown({
  deadline,
  serverNow,
  variant = "inline",
  className,
}: {
  deadline: string;
  serverNow: string;
  variant?: "inline" | "blocks";
  className?: string;
}) {
  const router = useRouter();
  const target = new Date(deadline).getTime();
  // Captured once on mount: server clock minus device clock.
  const [offset] = useState(() => new Date(serverNow).getTime() - Date.now());
  const [now, setNow] = useState(() => new Date(serverNow).getTime());
  const refreshed = useRef(false);

  useEffect(() => {
    const handle = setInterval(() => setNow(Date.now() + offset), 1000);
    return () => clearInterval(handle);
  }, [offset]);

  const remaining = target - now;
  useEffect(() => {
    if (remaining <= 0 && !refreshed.current) {
      refreshed.current = true;
      router.refresh();
    }
  }, [remaining, router]);

  const p = parts(remaining);
  const urgent = remaining > 0 && remaining < 24 * 3600 * 1000;

  if (remaining <= 0) {
    return <span className={cn("font-medium text-warning", className)}>Deadline passed</span>;
  }

  if (variant === "blocks") {
    const cells = [
      { v: p.days, l: "days" },
      { v: p.hours, l: "hrs" },
      { v: p.minutes, l: "min" },
      { v: p.seconds, l: "sec" },
    ];
    return (
      <div className={cn("grid grid-cols-4 gap-2", className)} role="timer" aria-live="off" aria-label="Time remaining">
        {cells.map((c) => (
          <div
            key={c.l}
            className={cn(
              "rounded-lg border bg-background px-2 py-2.5 text-center",
              urgent && "border-warning/30 bg-warning-soft",
            )}
          >
            <p className={cn("text-xl font-semibold tabular", urgent ? "text-warning" : "text-foreground")}>
              {String(c.v).padStart(2, "0")}
            </p>
            <p className="text-[0.7rem] tracking-wide text-muted-foreground uppercase">{c.l}</p>
          </div>
        ))}
      </div>
    );
  }

  const text =
    p.days > 0 ? `${p.days}d ${p.hours}h left` : p.hours > 0 ? `${p.hours}h ${p.minutes}m left` : `${p.minutes}m ${p.seconds}s left`;
  return (
    <span role="timer" className={cn("tabular", urgent ? "font-medium text-warning" : "text-muted-foreground", className)}>
      {text}
    </span>
  );
}
