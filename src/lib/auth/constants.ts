/** Shared between proxy.ts and server code; must not import server-only modules. */
export const SESSION_COOKIE = "jivh_session";
export const SESSION_TTL_DAYS = 7;
export const MAX_FAILED_LOGINS = 5;
export const LOCKOUT_MINUTES = 15;
