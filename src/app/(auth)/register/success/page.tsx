import { CheckCircle2, Clock, FileSearch, MailCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { Logo } from "@/components/brand/logo";
import { buttonVariants } from "@/components/ui/button";
import { getSessionUser } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Application submitted" };

const STEPS = [
  { icon: CheckCircle2, title: "Application received", text: "Your business details have been saved securely.", done: true },
  { icon: FileSearch, title: "Review by procurement office", text: "An administrator will verify your information and categories.", done: false },
  { icon: MailCheck, title: "Approval decision", text: "Your dashboard will show the outcome as soon as a decision is made.", done: false },
];

export default async function RegisterSuccessPage() {
  const user = await getSessionUser();

  return (
    <div className="flex flex-1 items-center justify-center px-5 py-12 sm:px-8">
      <div className="w-full max-w-lg">
        <Logo className="mb-10 lg:hidden" />
        <div className="rounded-2xl border bg-card p-6 shadow-card sm:p-8">
          <div className="flex size-12 items-center justify-center rounded-xl bg-success-soft">
            <CheckCircle2 className="size-6 text-success" />
          </div>
          <h1 className="mt-5 text-2xl font-semibold">Application submitted</h1>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            Thank you for registering with JI VendorHub. Your application is now{" "}
            <span className="inline-flex items-center gap-1 font-medium text-warning">
              <Clock className="size-3.5" /> awaiting Admin approval
            </span>
            . You can sign in at any time to check its status.
          </p>

          <ol className="mt-7 space-y-5">
            {STEPS.map(({ icon: Icon, title, text, done }) => (
              <li key={title} className="flex gap-3.5">
                <span className={`flex size-8 shrink-0 items-center justify-center rounded-full ${done ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"}`}>
                  <Icon className="size-4" />
                </span>
                <div>
                  <p className="text-sm font-medium">{title}</p>
                  <p className="mt-0.5 text-sm text-muted-foreground">{text}</p>
                </div>
              </li>
            ))}
          </ol>

          <div className="mt-8 border-t pt-6">
            <Link href={user ? "/vendor" : "/login"} className={buttonVariants({ size: "lg", className: "w-full" })}>
              {user ? "Go to your dashboard" : "Sign in"}
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
