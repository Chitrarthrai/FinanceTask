import { addMonthsClamped, toLocalDate, toLocalTime, type LocalDate } from "./dates";

/** LocalDates carry no zone, so they are formatted as UTC midnight in UTC. */
const fmt = (d: LocalDate, o: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en-IN", { ...o, timeZone: "UTC" }).format(new Date(`${d}T00:00:00Z`));

export const longDate = (d: LocalDate) => fmt(d, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
export const shortDate = (d: LocalDate) => fmt(d, { day: "numeric", month: "short" });
export const monthName = (month: string) => fmt(`${month}-01`, { month: "long" });
export const monthTitle = (month: string) => fmt(`${month}-01`, { month: "long", year: "numeric" });
export const shiftMonth = (month: string, n: number) => addMonthsClamped(`${month}-01`, n).slice(0, 7);

export const addDays = (d: LocalDate, n: number) =>
  new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** "Thu 17 Dec" */
export const weekdayDate = (d: LocalDate) => fmt(d, { weekday: "short", day: "numeric", month: "short" }).replace(",", "");

export function dayTitle(d: LocalDate, today: LocalDate): string {
  const day = weekdayDate(d);
  if (d === today) return `Today · ${day}`;
  if (d === addDays(today, -1)) return `Yesterday · ${day}`;
  if (d === addDays(today, 1)) return `Tomorrow · ${day}`;
  return day;
}

export const clock = (iso: string, timeZone: string) =>
  new Intl.DateTimeFormat("en-IN", { timeZone, hour: "numeric", minute: "2-digit", hour12: true })
    .format(new Date(iso))
    .toUpperCase();

export function dueLabel(iso: string | null, timeZone: string, today: LocalDate): string {
  if (!iso) return "No date";
  const d = toLocalDate(new Date(iso), timeZone);
  const day = d === today ? "Today" : fmt(d, { weekday: "short", day: "numeric", month: "short" });
  return `${d < today ? "Overdue · " : ""}${day} · ${clock(iso, timeZone)}`;
}

export const errorText = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback);

export function greeting(now: Date, timeZone: string): string {
  const hour = Number(toLocalTime(now, timeZone).slice(0, 2));
  if (hour < 5) return "Good night";
  if (hour < 12) return "Good morning";
  return hour < 17 ? "Good afternoon" : "Good evening";
}

export function timeOfDay(hour: number): "dawn" | "day" | "dusk" | "night" {
  if (hour >= 5 && hour < 9) return "dawn";
  if (hour >= 9 && hour < 17) return "day";
  if (hour >= 17 && hour < 21) return "dusk";
  return "night";
}

interface Dated {
  localDate: LocalDate;
  type: "expense" | "income";
  amount: number;
  reviewStatus: string;
}
/** Newest day first. The total counts approved rows only, as the budget does. */
export function groupByDay<T extends Dated>(list: T[]): { date: LocalDate; items: T[]; total: number }[] {
  const days = new Map<string, T[]>();
  for (const t of list) days.set(t.localDate, [...(days.get(t.localDate) ?? []), t]);
  return [...days]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([date, items]) => ({
      date,
      items,
      total: items.reduce((s, t) => s + (t.reviewStatus === "approved" ? (t.type === "income" ? t.amount : -t.amount) : 0), 0),
    }));
}
