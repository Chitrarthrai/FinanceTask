import { addMonthsClamped, paletteSlot, toLocalDate, type LocalDate } from "@financetask/core";

/** LocalDates carry no zone, so they are formatted as UTC midnight in UTC. */
const fmt = (d: LocalDate, o: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en-IN", { ...o, timeZone: "UTC" }).format(new Date(`${d}T00:00:00Z`));

export const longDate = (d: LocalDate) => fmt(d, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
export const shortDate = (d: LocalDate) => fmt(d, { day: "numeric", month: "short" });
export const monthName = (month: string) => fmt(`${month}-01`, { month: "long" });
export const monthTitle = (month: string) => fmt(`${month}-01`, { month: "long", year: "numeric" });
export const shiftMonth = (month: string, n: number) => addMonthsClamped(`${month}-01`, n).slice(0, 7);

const addDays = (d: LocalDate, n: number) =>
  new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

export function dayTitle(d: LocalDate, today: LocalDate): string {
  const day = fmt(d, { weekday: "short", day: "numeric", month: "short" });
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

export function categoryColor(color: string | null): string {
  const slot = paletteSlot(color);
  return slot === null ? (color as string) : `var(--color-category-${slot})`;
}

export const errorText = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback);
