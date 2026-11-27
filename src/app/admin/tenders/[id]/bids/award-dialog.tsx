"use client";

import { Award, Loader2 } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { FormAlert } from "@/components/forms/form-field";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { pluralDays } from "@/lib/bidding";
import { formatPKR } from "@/lib/money";
import { awardTenderAction } from "@/server/bids/admin-actions";

export function AwardDialog({
  tenderId,
  bid,
  isLowest,
  size = "sm",
}: {
  tenderId: string;
  bid: { bidId: string; vendorName: string; totalPrice: string; deliveryDays: number; versionNumber: number };
  isLowest: boolean;
  size?: "sm" | "default";
}) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const confirm = () => {
    setError(null);
    startTransition(async () => {
      const result = await awardTenderAction(tenderId, { bidId: bid.bidId, note: note.trim() });
      if (result.ok) {
        setOpen(false);
        toast.success(result.message ?? "Tender awarded.");
      } else {
        setError(result.fieldErrors?.note?.[0] ?? result.error);
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !pending && setOpen(next)}>
      <DialogTrigger asChild>
        <Button size={size} variant="outline" aria-label={`Award to ${bid.vendorName}`}>
          <Award /> Award
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Award this tender to {bid.vendorName}?</DialogTitle>
          <DialogDescription>
            This is final. The selected vendor and all other invited vendors are notified of the outcome. Competing
            prices are never shown to vendors.
          </DialogDescription>
        </DialogHeader>

        <dl className="grid grid-cols-3 gap-4 rounded-lg border bg-muted/30 p-4 text-sm">
          <div className="col-span-3 sm:col-span-1">
            <dt className="text-xs text-muted-foreground">Quoted price</dt>
            <dd className="font-semibold tabular">{formatPKR(bid.totalPrice)}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Delivery</dt>
            <dd className="font-medium">{pluralDays(bid.deliveryDays)}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Bid version</dt>
            <dd className="font-medium">v{bid.versionNumber}</dd>
          </div>
        </dl>
        {!isLowest ? (
          <p className="rounded-lg border border-warning/20 bg-warning-soft px-3.5 py-2.5 text-sm text-warning">
            This is not the lowest-priced bid. Please record the reason (quality, delivery or suitability) in the award note.
          </p>
        ) : null}

        <div className="flex flex-col gap-1.5">
          <label htmlFor="award-note" className="text-sm font-medium">
            Award note <span className="text-destructive">*</span>
          </label>
          <Textarea
            id="award-note"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={4}
            maxLength={1000}
            placeholder="Basis of selection, e.g. best combination of price, material quality and delivery commitment."
          />
          <p className="text-[0.8rem] text-muted-foreground">Kept on the award record. Minimum 5 characters. {note.length}/1000</p>
        </div>

        {error ? <FormAlert>{error}</FormAlert> : null}

        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline" disabled={pending}>
              Cancel
            </Button>
          </DialogClose>
          <Button onClick={confirm} disabled={pending || note.trim().length < 5}>
            {pending ? <Loader2 className="animate-spin" /> : <Award />}
            Confirm award
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
