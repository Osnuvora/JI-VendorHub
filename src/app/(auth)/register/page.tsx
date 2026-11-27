import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { Logo } from "@/components/brand/logo";
import { homeFor } from "@/lib/auth/dal";
import { getSessionUser } from "@/lib/auth/session";
import { listActiveCategories } from "@/server/categories/queries";

import { RegisterForm } from "./register-form";

export const metadata: Metadata = { title: "Vendor registration" };

export default async function RegisterPage() {
  const user = await getSessionUser();
  if (user) redirect(homeFor(user));

  const categories = await listActiveCategories();

  return (
    <div className="flex flex-1 justify-center px-5 py-12 sm:px-8 lg:py-16">
      <div className="w-full max-w-2xl">
        <Logo className="mb-10 lg:hidden" />
        <div className="mb-8">
          <p className="text-xs font-medium tracking-[0.16em] text-primary uppercase">Vendor application</p>
          <h1 className="mt-2 text-2xl font-semibold">Register your business</h1>
          <p className="mt-1.5 text-sm text-muted-foreground">
            Applications are reviewed by the procurement office. Once approved, you will be able to view
            published tenders. Already registered?{" "}
            <Link href="/login" className="font-medium text-primary underline-offset-4 hover:underline">
              Sign in
            </Link>
          </p>
        </div>
        <RegisterForm categories={categories} />
      </div>
    </div>
  );
}
