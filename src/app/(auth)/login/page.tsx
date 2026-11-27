import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { Logo } from "@/components/brand/logo";
import { homeFor } from "@/lib/auth/dal";
import { getSessionUser } from "@/lib/auth/session";
import { safeRedirectPath } from "@/lib/paths";

import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const user = await getSessionUser();
  if (user) redirect(homeFor(user));

  const { next } = await searchParams;
  const nextPath = safeRedirectPath(typeof next === "string" ? next : undefined, "");

  return (
    <div className="flex flex-1 items-center justify-center px-5 py-12 sm:px-8">
      <div className="w-full max-w-sm">
        <Logo className="mb-10 lg:hidden" />
        <div className="mb-8">
          <h1 className="text-2xl font-semibold">Welcome back</h1>
          <p className="mt-1.5 text-sm text-muted-foreground">Sign in to your JI VendorHub account.</p>
        </div>
        <LoginForm next={nextPath} />
        <div className="mt-8 rounded-xl border bg-card p-4 text-sm shadow-card">
          <p className="font-medium text-foreground">New vendor?</p>
          <p className="mt-0.5 text-muted-foreground">
            Apply to join our supplier network.{" "}
            <Link href="/register" className="font-medium text-primary underline-offset-4 hover:underline">
              Register your business
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
