import { fromLocalDateTime, toLocalTime } from "./dates";
import { addDays } from "./labels";
import { dueParts } from "./tasks";

/** When a task without a time of day reminds. */
export const MORNING = "09:00";
const DAY = 1440, MINUTE = 60_000;

/** The choices a form offers. Without a time only whole days make sense, and they remind in the morning. */
export const reminderChoices = (timed: boolean): { minutes: 0 | 10 | 60 | 1440; label: string }[] => timed
  ? [{ minutes: 0, label: "When it's due" }, { minutes: 10, label: "10 min before" }, { minutes: 60, label: "1 hour before" }, { minutes: 1440, label: "1 day before" }]
  : [{ minutes: 0, label: "That day, 9:00 AM" }, { minutes: 1440, label: "The day before, 9:00 AM" }];

/** The instant a task reminds, or null when it doesn't. */
export function reminderAt(t: { dueAt: string | null; remindMinutesBefore: number | null }, timeZone: string): string | null {
  if (!t.dueAt || t.remindMinutesBefore === null) return null;
  const { date, time } = dueParts(t.dueAt, timeZone);
  if (!date) return null;
  if (!time) return fromLocalDateTime(t.remindMinutesBefore >= DAY ? addDays(date, -1) : date, MORNING, timeZone);
  // "1 day before" is the same time the day before, also when the clocks change in between.
  if (t.remindMinutesBefore === DAY) return fromLocalDateTime(addDays(date, -1), time, timeZone);
  return new Date(Date.parse(t.dueAt) - t.remindMinutesBefore * MINUTE).toISOString();
}

export interface Reminder<T> { task: T; at: string; /** Changes with the due time, so a moved task reminds again. */ key: string }
/** Open tasks whose reminder has come since `from`, newest first. */
export function remindersDue<T extends { id: string; status: string; dueAt: string | null; remindMinutesBefore: number | null }>(tasks: T[], timeZone: string, now: Date, from: Date): Reminder<T>[] {
  return tasks.flatMap((task) => {
    if (task.status !== "todo" && task.status !== "in_progress") return [];
    const at = reminderAt(task, timeZone), ms = at ? Date.parse(at) : NaN;
    return at && ms <= now.getTime() && ms >= from.getTime() ? [{ task, at, key: `${task.id}@${at}` }] : [];
  }).sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

export interface QuietHours { from: string; until: string; /** Urgent tasks remind anyway. */ urgent: boolean }
export const QUIET: QuietHours = { from: "22:30", until: "07:00", urgent: true };
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** What is stored, or null when there are none. */
export function toQuietHours(v: unknown): QuietHours | null {
  const q = v as Partial<QuietHours> | null;
  return q && typeof q === "object" && TIME.test(String(q.from)) && TIME.test(String(q.until)) ? { from: q.from!, until: q.until!, urgent: q.urgent === true } : null;
}
/** Until is not included. The same time twice means no quiet hours at all. */
export function isQuiet(q: QuietHours | null, now: Date, timeZone: string): boolean {
  if (!q || q.from === q.until) return false;
  const t = toLocalTime(now, timeZone);
  return q.from < q.until ? t >= q.from && t < q.until : t >= q.from || t < q.until;
}
