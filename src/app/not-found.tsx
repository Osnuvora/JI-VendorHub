import { FileQuestion } from "lucide-react";
import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="flex flex-1 items-center justify-center px-6 py-24">
      <div className="max-w-md text-center">
        <div className="mx-auto flex size-12 items-center justify-center rounded-xl bg-accent">
          <FileQuestion className="size-6 text-primary" />
        </div>
        <p className="mt-5 text-xs font-medium tracking-[0.16em] text-primary uppercase">404</p>
        <h1 className="mt-1 text-xl font-semibold">Page not found</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          The page you are looking for doesn&apos;t exist, or you don&apos;t have access to it.
        </p>
        <Link href="/" className={buttonVariants({ className: "mt-6" })}>
          Back to dashboard
        </Link>
      </div>
    </div>
  );
}
