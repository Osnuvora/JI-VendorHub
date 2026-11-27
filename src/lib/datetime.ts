/**
 * All dates are entered and displayed in Pakistan Standard Time.
 * PKT is a fixed UTC+05:00 offset (no daylight saving), so conversion is
 * deterministic on both server and client regardless of machine timezone.
 */
export const APP_TIME_ZONE = "Asia/Karachi";
const PKT_OFFSET = "+05:00";

const LOCAL_DATETIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
const LOCAL_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function isLocalDateTime(value: string): boolean {
  return LOCAL_DATETIME.test(value) && !Number.isNaN(parseLocalDateTime(value).getTime());
}

export function isLocalDate(value: string): boolean {
  return LOCAL_DATE.test(value) && !Number.isNaN(parseLocalDate(value).getTime());
}

/** "2026-12-01T17:00" (PKT) → Date */
export function parseLocalDateTime(value: string): Date {
  return new Date(`${value}:00${PKT_OFFSET}`);
}

/** "2026-12-01" → Date at UTC midnight (for @db.Date columns). */
export function parseLocalDate(value: string): Date {
  return new Date(`${value}T00:00:00Z`);
}

type DateParts = Record<"year" | "month" | "day" | "hour" | "minute", string>;

function partsIn(date: Date, timeZone: string): DateParts {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  return Object.fromEntries(fmt.formatToParts(date).map((p) => [p.type, p.value])) as DateParts;
}

/** Date → "YYYY-MM-DDTHH:mm" in PKT, for <input type="datetime-local">. */
export function toLocalDateTimeInput(date: Date | null | undefined): string {
  if (!date) return "";
  const p = partsIn(date, APP_TIME_ZONE);
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}

/** @db.Date value → "YYYY-MM-DD", for <input type="date">. */
export function toLocalDateInput(date: Date | null | undefined): string {
  if (!date) return "";
  return date.toISOString().slice(0, 10);
}

export function formatDateTime(date: Date | null | undefined): string {
  if (!date) return "—";
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: APP_TIME_ZONE,
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(date);
}

/** Pass dateOnly for @db.Date columns (stored at UTC midnight). */
export function formatDate(date: Date | null | undefined, opts?: { dateOnly?: boolean }): string {
  if (!date) return "—";
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: opts?.dateOnly ? "UTC" : APP_TIME_ZONE,
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);
}

export function formatRelative(date: Date, now: Date = new Date()): string {
  const seconds = Math.round((date.getTime() - now.getTime()) / 1000);
  const rtf = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
  const units: [Intl.RelativeTimeFormatUnit, number][] = [
    ["day", 86400],
    ["hour", 3600],
    ["minute", 60],
  ];
  for (const [unit, size] of units) {
    if (Math.abs(seconds) >= size) return rtf.format(Math.round(seconds / size), unit);
  }
  return "just now";
}

/** Calendar date ("YYYY-MM-DD") of an instant in Pakistan Standard Time. */
export function pktDateString(date: Date): string {
  return toLocalDateTimeInput(date).slice(0, 10);
}

/** Add whole days to a "YYYY-MM-DD" string. */
export function addDaysToDateString(value: string, days: number): string {
  const d = parseLocalDate(value);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
