import { ArrowRight } from "lucide-react";
import Link from "next/link";

import { WorkOrderStatusBadge } from "@/components/shared/status-badge";
import { Progress } from "@/components/ui/progress";
import { formatDate } from "@/lib/datetime";
import { formatPKR } from "@/lib/money";
import { vendorCanReport, vendorCanRespond } from "@/lib/work-orders";
import type { VendorWorkOrderListItemDTO } from "@/server/work-orders/queries";

function nextStep(w: VendorWorkOrderListItemDTO): string | null {
  if (vendorCanRespond(w.status)) return "Accept or decline";
  if (vendorCanReport(w.status)) return "Report progress";
  return null;
}

/** The vendor's own work orders (DTOs only). */
export function VendorWorkOrderList({ items }: { items: VendorWorkOrderListItemDTO[] }) {
  return (
    <ul className="divide-y">
      {items.map((w) => {
        const step = nextStep(w);
        return (
          <li key={w.id}>
            <Link
              href={`/vendor/work-orders/${w.id}`}
              className="group grid grid-cols-1 gap-3 px-5 py-4 transition-colors hover:bg-muted/40 sm:px-6 md:grid-cols-[minmax(0,1fr)_9rem_10rem_11rem_1.25rem] md:items-center md:gap-5"
            >
              <div className="min-w-0">
                <p className="font-mono text-sm font-medium group-hover:text-primary">{w.workOrderNumber}</p>
                <p className="truncate text-xs text-muted-foreground">
                  {w.tenderReference} · {w.tenderTitle}
                </p>
              </div>
              <div className="text-sm">
                <p className="font-medium tabular">{formatPKR(w.awardedPrice)}</p>
                <p className="text-xs text-muted-foreground">Due {formatDate(w.requiredCompletionDate, { dateOnly: true })}</p>
              </div>
              <div className="flex items-center gap-2">
                <Progress value={w.progressPercent} className="h-1.5" aria-label={`${w.progressPercent}% complete`} />
                <span className="w-9 text-right text-xs text-muted-foreground tabular">{w.progressPercent}%</span>
              </div>
              <div>
                <WorkOrderStatusBadge status={w.status} />
                {step ? <p className="mt-1 text-xs font-medium text-primary">{step}</p> : null}
              </div>
              <ArrowRight className="hidden size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5 md:block" />
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
