"use client";

import { Ban, CheckCircle2, RotateCcw, XCircle } from "lucide-react";

import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Button } from "@/components/ui/button";
import type { VendorStatusValue } from "@/lib/constants";
import { changeVendorStatusAction } from "@/server/vendors/actions";

export function VendorStatusActions({
  vendorId,
  businessName,
  status,
}: {
  vendorId: string;
  businessName: string;
  status: VendorStatusValue;
}) {
  const approve = (
    <ConfirmDialog
      trigger={
        <Button>
          <CheckCircle2 /> Approve
        </Button>
      }
      title="Approve vendor?"
      description={`${businessName} will become an approved vendor and will be able to view published tenders.`}
      confirmLabel="Approve vendor"
      onConfirm={() => changeVendorStatusAction(vendorId, { action: "approve", reason: "" })}
    />
  );

  switch (status) {
    case "PENDING":
      return (
        <>
          <ConfirmDialog
            trigger={
              <Button variant="outline" className="text-destructive hover:text-destructive">
                <XCircle /> Reject
              </Button>
            }
            title="Reject application?"
            description={`The vendor will see this reason on their dashboard. You can still approve ${businessName} later.`}
            confirmLabel="Reject application"
            tone="destructive"
            reason={{ label: "Reason for rejection", required: true, placeholder: "e.g. Incomplete business information" }}
            onConfirm={(reason) => changeVendorStatusAction(vendorId, { action: "reject", reason })}
          />
          {approve}
        </>
      );
    case "REJECTED":
      return approve;
    case "APPROVED":
      return (
        <ConfirmDialog
          trigger={
            <Button variant="outline" className="text-destructive hover:text-destructive">
              <Ban /> Suspend
            </Button>
          }
          title="Suspend vendor?"
          description={`${businessName} will lose access to tenders until reactivated. The vendor will see this reason.`}
          confirmLabel="Suspend vendor"
          tone="destructive"
          reason={{ label: "Reason for suspension", required: true, placeholder: "e.g. Repeated delivery delays" }}
          onConfirm={(reason) => changeVendorStatusAction(vendorId, { action: "suspend", reason })}
        />
      );
    case "SUSPENDED":
      return (
        <ConfirmDialog
          trigger={
            <Button>
              <RotateCcw /> Reactivate
            </Button>
          }
          title="Reactivate vendor?"
          description={`${businessName} will be approved again and regain access to published tenders.`}
          confirmLabel="Reactivate vendor"
          onConfirm={() => changeVendorStatusAction(vendorId, { action: "reactivate", reason: "" })}
        />
      );
  }
}
