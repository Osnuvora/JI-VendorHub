"use client";

import { UserMinus } from "lucide-react";

import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Button } from "@/components/ui/button";
import { withdrawInvitationAction } from "@/server/invitations/actions";

export function WithdrawInvitationButton({ invitationId, vendorName }: { invitationId: string; vendorName: string }) {
  return (
    <ConfirmDialog
      trigger={
        <Button variant="ghost" size="icon-sm" aria-label={`Remove invitation of ${vendorName}`} title="Remove invitation">
          <UserMinus />
        </Button>
      }
      title="Remove invitation?"
      description={`${vendorName} will no longer be able to view this tender or submit a bid. You can invite them again while the tender is open.`}
      confirmLabel="Remove invitation"
      tone="destructive"
      onConfirm={() => withdrawInvitationAction(invitationId)}
    />
  );
}
