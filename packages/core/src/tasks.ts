import { fromLocalDateTime, monthRange, toLocalDate, toLocalTime, type LocalDate } from "./dates";
import { addDays, clock, weekdayDate } from "./labels";

/** A due date always has a time in the database. The last minute of the day stands for "that day, no time". */
export const NO_TIME = "23:59";

export const toDue = (date: LocalDate | "", time: string | undefined, timeZone: string): string | null =>
  date ? fromLocalDateTime(date, time || NO_TIME, timeZone) : null;

/** The date and time as a form shows them; empty when there is none. */
export function dueParts(dueAt: string | null, timeZone: string): { date: LocalDate | ""; time: string } {
  if (!dueAt) return { date: "", time: "" };
  const at = new Date(dueAt), time = toLocalTime(at, timeZone);
  return { date: toLocalDate(at, timeZone), time: time === NO_TIME ? "" : time };
}

const dayNumber = (d: LocalDate) => Date.parse(`${d}T00:00:00Z`) / 86_400_000;

/** When it is due, under the heading that already says "Today" or "Overdue". */
export function dueText(dueAt: string | null, timeZone: string, today: LocalDate): string {
  const { date, time } = dueParts(dueAt, timeZone);
  if (!date) return "Someday";
  if (date === today) return time ? clock(dueAt!, timeZone) : "Today";
  const day = `${weekdayDate(date)}${date.slice(0, 4) === today.slice(0, 4) ? "" : ` ${date.slice(0, 4)}`}`;
  const late = dayNumber(today) - dayNumber(date);
  if (late > 0) return `${day} · ${late} ${late === 1 ? "day" : "days"} late`;
  return time ? `${day} · ${clock(dueAt!, timeZone)}` : day;
}

export type DueFilter = "" | "overdue" | "today" | "week" | "none";
export function matchesDue(dueAt: string | null, filter: DueFilter, timeZone: string, today: LocalDate): boolean {
  if (!filter) return true;
  const { date } = dueParts(dueAt, timeZone);
  if (!date || filter === "none") return !date && filter === "none";
  if (filter === "overdue") return date < today;
  return filter === "today" ? date === today : date >= today && date <= addDays(today, 6);
}

/** Open tasks by urgency, each group soonest first. */
export function groupTasks<T extends { dueAt: string | null }>(tasks: T[], timeZone: string, today: LocalDate): Record<"overdue" | "today" | "upcoming" | "none", T[]> {
  const out = { overdue: [] as T[], today: [] as T[], upcoming: [] as T[], none: [] as T[] };
  for (const t of [...tasks].sort((a, b) => Date.parse(a.dueAt ?? "") - Date.parse(b.dueAt ?? "") || 0)) {
    const { date } = dueParts(t.dueAt, timeZone);
    out[!date ? "none" : date < today ? "overdue" : date === today ? "today" : "upcoming"].push(t);
  }
  return out;
}

/** The days of a month's calendar page, in whole weeks. `weekStart`: 1 Monday, 0 Sunday. */
export function calendarDays(month: string, weekStart: 0 | 1 = 1): LocalDate[] {
  const { start, end } = monthRange(month);
  const before = (new Date(`${start}T00:00:00Z`).getUTCDay() - weekStart + 7) % 7;
  const first = addDays(start, -before);
  const length = Math.ceil((dayNumber(end) - dayNumber(first) + 1) / 7) * 7;
  return Array.from({ length }, (_, i) => addDays(first, i));
}
