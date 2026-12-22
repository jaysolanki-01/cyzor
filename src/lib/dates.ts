// All "today" and month logic uses Asia/Kolkata. Months are strings 'YYYY-MM'
// in the UI/URL and the first day of the month ('YYYY-MM-01') in the database.
export const TZ = "Asia/Kolkata";
const MONTH_RE = /^(\d{4})-(0[1-9]|1[0-2])$/;

/** Today's date in IST as 'YYYY-MM-DD'. */
export function todayIST(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

export function currentMonthIST(now: Date = new Date()): string {
  return todayIST(now).slice(0, 7);
}

export function isMonth(v: unknown): v is string {
  return typeof v === "string" && MONTH_RE.test(v);
}

/** Parse a month from user input, falling back to the current IST month. */
export function parseMonth(v: unknown, now: Date = new Date()): string {
  return isMonth(v) ? v : currentMonthIST(now);
}

export function addMonths(month: string, delta: number): string {
  const m = MONTH_RE.exec(month);
  if (!m) throw new Error(`Invalid month: ${month}`);
  const idx = Number(m[1]) * 12 + (Number(m[2]) - 1) + delta;
  return `${Math.floor(idx / 12)}-${String((idx % 12) + 1).padStart(2, "0")}`;
}

/** 'YYYY-MM' -> 'YYYY-MM-01' for database columns. */
export function monthStart(month: string): string {
  if (!isMonth(month)) throw new Error(`Invalid month: ${month}`);
  return `${month}-01`;
}

export function monthEnd(month: string): string {
  const next = monthStart(addMonths(month, 1));
  const d = new Date(`${next}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

export function monthLabel(month: string): string {
  return new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric", timeZone: "UTC" }).format(
    new Date(`${monthStart(month)}T00:00:00Z`),
  );
}
