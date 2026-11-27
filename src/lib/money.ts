/**
 * PKR amounts travel as decimal strings ("1250000.50") and are formatted
 * without floating-point conversion. Arithmetic happens server-side with
 * Prisma.Decimal.
 */
const MONEY = /^(\d+)(?:\.(\d{1,2}))?$/;

const grouping = new Intl.NumberFormat("en-PK", { useGrouping: true, maximumFractionDigits: 0 });

/** "1250000.5" → "Rs 1,250,000.50" */
export function formatPKR(value: string | null | undefined, opts?: { symbol?: boolean }): string {
  if (value == null || value === "") return "—";
  const m = MONEY.exec(value.trim());
  if (!m) return value;
  const whole = grouping.format(BigInt(m[1]));
  const cents = (m[2] ?? "").padEnd(2, "0");
  const text = `${whole}.${cents}`;
  return opts?.symbol === false ? text : `Rs ${text}`;
}

/** Strip grouping commas and spaces typed by users: "1,25,000" → "125000". */
export function normalizeMoneyInput(value: string): string {
  return value.replace(/[,\s]/g, "");
}

/** Valid PKR amount: positive, up to 10 integer digits and 2 decimals. */
export function isValidMoney(value: string): boolean {
  const m = /^(\d{1,10})(?:\.(\d{1,2}))?$/.exec(value);
  if (!m) return false;
  return /[1-9]/.test(m[1] + (m[2] ?? ""));
}

export const MAX_BID_AMOUNT_LABEL = "Rs 9,999,999,999.99";
