"use client";

import { CheckCheck, Loader2 } from "lucide-react";
import { useTransition, type ReactNode } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { markAllNotificationsReadAction, openNotificationAction } from "@/server/notifications/actions";

export function NotificationLink({ id, unread, children }: { id: string; unread: boolean; children: ReactNode }) {
  const [pending, startTransition] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const result = await openNotificationAction(id);
          if (result && !result.ok) toast.error(result.error);
        })
      }
      className={cn(
        "flex w-full items-start gap-4 px-5 py-4 text-left transition-colors hover:bg-muted/40 sm:px-6",
        unread && "bg-accent/30",
        pending && "opacity-70",
      )}
    >
      {children}
    </button>
  );
}

export function MarkAllReadButton() {
  const [pending, startTransition] = useTransition();
  return (
    <Button
      variant="outline"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const result = await markAllNotificationsReadAction();
          if (result.ok) toast.success(result.message ?? "Done.");
          else toast.error(result.error);
        })
      }
    >
      {pending ? <Loader2 className="animate-spin" /> : <CheckCheck />} Mark all as read
    </Button>
  );
}
