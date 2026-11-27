"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect } from "react";
import { toast } from "sonner";

/** Shows a one-time toast for ?param=value after a redirect, then cleans the URL. */
export function FlashToast({ param, messages }: { param: string; messages: Record<string, string> }) {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const value = searchParams.get(param);

  useEffect(() => {
    if (!value) return;
    const message = messages[value];
    if (message) toast.success(message);
    const sp = new URLSearchParams(searchParams.toString());
    sp.delete(param);
    router.replace(sp.size ? `${pathname}?${sp}` : pathname, { scroll: false });
  }, [value, messages, param, pathname, router, searchParams]);

  return null;
}
