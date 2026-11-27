import { NextResponse, type NextRequest } from "next/server";

import { SESSION_COOKIE } from "@/lib/auth/constants";

const PROTECTED_PREFIXES = ["/admin", "/vendor", "/account", "/notifications"];

/**
 * Optimistic check only: redirects signed-out visitors away from protected
 * areas before rendering. Real authentication and role authorisation happen
 * server-side in every page, Server Action and Route Handler (src/lib/auth/dal.ts).
 *
 * request.nextUrl.pathname excludes basePath, and cloned URLs keep it, so this
 * works unchanged under /BidSystemJI.
 */
export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const isProtected = PROTECTED_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));

  if (isProtected && !request.cookies.has(SESSION_COOKIE)) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    url.searchParams.set("next", `${pathname}${search}`);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/admin/:path*", "/vendor/:path*", "/account/:path*", "/notifications/:path*"],
};
