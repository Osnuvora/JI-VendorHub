/**
 * Deployment base path ("" locally, "/BidSystemJI" in production).
 * next/link, redirect() and router navigation apply it automatically;
 * use withBasePath() only for raw URLs such as fetch() or <a href download>.
 */
export const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

export function withBasePath(pathname: string): string {
  return `${BASE_PATH}${pathname.startsWith("/") ? pathname : `/${pathname}`}`;
}

/**
 * Accept only same-site relative paths for post-login redirects to prevent
 * open redirects ("//evil.com", "https://…", "/\evil.com").
 */
export function safeRedirectPath(value: unknown, fallback: string): string {
  if (typeof value !== "string") return fallback;
  if (!value.startsWith("/") || value.startsWith("//") || value.includes("\\")) {
    return fallback;
  }
  return value;
}
