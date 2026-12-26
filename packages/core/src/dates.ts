/** Calendar date `YYYY-MM-DD` in the user's time zone. Never machine-local. */
export type LocalDate = string;

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MONTH_RE = /^(\d{4})-(\d{2})$/;

function dim(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

function parseDate(d: LocalDate): { y: number; m: number; day: number } {
  const r = DATE_RE.exec(d);
  if (!r) throw new RangeError(`Invalid LocalDate: ${d}`);
  const y = Number(r[1]), m = Number(r[2]), day = Number(r[3]);
  if (m < 1 || m > 12 || day < 1 || day > dim(y, m)) throw new RangeError(`Invalid LocalDate: ${d}`);
  return { y, m, day };
}

function parseMonth(s: string): { y: number; m: number } {
  const r = MONTH_RE.exec(s);
  if (!r) throw new RangeError(`Invalid month: ${s}`);
  const y = Number(r[1]), m = Number(r[2]);
  if (m < 1 || m > 12) throw new RangeError(`Invalid month: ${s}`);
  return { y, m };
}

const p2 = (n: number) => String(n).padStart(2, "0");
const p4 = (n: number) => String(n).padStart(4, "0");

export function toLocalDate(instant: Date, timeZone: string): LocalDate {
  const d = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(instant);
  return d.padStart(10, "0"); // years before 1000 come without their zeros
}

/** A real date in a year people mean. While "2027" is being typed, a date field reads 0002, 0020 and 0202 first. */
export function isDueDate(d: string): boolean {
  return isLocalDate(d) && d >= "2000-01-01" && d < "2101-01-01";
}

export function daysInMonth(d: LocalDate): number {
  const { y, m } = parseDate(d);
  return dim(y, m);
}

export function daysRemainingInclusive(d: LocalDate): number {
  const { y, m, day } = parseDate(d);
  return dim(y, m) - day + 1;
}

export function monthOf(d: LocalDate): string {
  const { y, m } = parseDate(d);
  return `${p4(y)}-${p2(m)}`;
}

export function monthRange(month: string): { start: LocalDate; end: LocalDate } {
  const { y, m } = parseMonth(month);
  return { start: `${p4(y)}-${p2(m)}-01`, end: `${p4(y)}-${p2(m)}-${p2(dim(y, m))}` };
}

export function addMonthsClamped(anchor: LocalDate, n: number): LocalDate {
  const { y, m, day } = parseDate(anchor);
  const idx = y * 12 + (m - 1) + n;
  const ty = Math.floor(idx / 12);
  const tm = (idx % 12 + 12) % 12 + 1;
  return `${p4(ty)}-${p2(tm)}-${p2(Math.min(day, dim(ty, tm)))}`;
}

export function lastNMonths(today: LocalDate, n: number): string[] {
  const { y, m } = parseDate(today);
  const out: string[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const idx = y * 12 + (m - 1) - i;
    out.push(`${p4(Math.floor(idx / 12))}-${p2(idx % 12 + 1)}`);
  }
  return out;
}

/** True when `d` is a real calendar date in `YYYY-MM-DD` form (rejects 2026-02-30). */
export function isLocalDate(d: unknown): d is LocalDate {
  if (typeof d !== "string") return false;
  try {
    parseDate(d);
    return true;
  } catch {
    return false;
  }
}

/** `HH:mm` (24 h) of an instant in a time zone. */
export function toLocalTime(instant: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(instant);
}

/** The instant (ISO, UTC) at which the clock in `timeZone` reads `date` `time`. */
export function fromLocalDateTime(date: LocalDate, time: string, timeZone: string): string {
  const { y, m, day } = parseDate(date);
  const r = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time);
  if (!r) throw new RangeError(`Invalid time: ${time}`);
  const wall = Date.UTC(y, m - 1, day, Number(r[1]), Number(r[2]));
  const offsetAt = (t: number) => {
    const d = new Date(t);
    const [ly, lm, ld] = toLocalDate(d, timeZone).split("-").map(Number);
    const [h, min] = toLocalTime(d, timeZone).split(":").map(Number);
    return Date.UTC(ly, lm - 1, ld, h, min) - Math.floor(t / 60000) * 60000;
  };
  // The second pass corrects the offset when a DST change lies between the two guesses.
  const first = wall - offsetAt(wall);
  return new Date(wall - offsetAt(first)).toISOString();
}
