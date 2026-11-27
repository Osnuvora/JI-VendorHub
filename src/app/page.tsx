import { redirect } from "next/navigation";

import { homeFor } from "@/lib/auth/dal";
import { getSessionUser } from "@/lib/auth/session";

export default async function RootPage() {
  const user = await getSessionUser();
  redirect(user ? homeFor(user) : "/login");
}
