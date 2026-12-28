import type { Frequency } from "./recurrence";
import { addMonthsClamped, toLocalDate, toLocalTime, type LocalDate } from "./dates";

/** LocalDates carry no zone, so they are formatted as UTC midnight in UTC. */
const fmt = (d: LocalDate, o: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en-IN", { ...o, timeZone: "UTC" }).format(new Date(`${d}T00:00:00Z`));

export const longDate = (d: LocalDate) => fmt(d, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
export const shortDate = (d: LocalDate) => fmt(d, { day: "numeric", month: "short" });
export const monthName = (month: string) => fmt(`${month}-01`, { month: "long" });
export const monthTitle = (month: string) => fmt(`${month}-01`, { month: "long", year: "numeric" });
export const shiftMonth = (month: string, n: number) => addMonthsClamped(`${month}-01`, n).slice(0, 7);

/** "28 Dec", or "25 Dec 2027" when it isn't this year. */
export const nearDate = (d: LocalDate, today: LocalDate) => `${shortDate(d)}${d.slice(0, 4) === today.slice(0, 4) ? "" : ` ${d.slice(0, 4)}`}`;

/** 1st, 2nd, 3rd, 11th */
export const nth = (n: number) => `${n}${n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th"}`;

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
  // The last minute of a day stands for "no time": see tasks.ts.
  const time = toLocalTime(new Date(iso), timeZone) === "23:59" ? "" : ` · ${clock(iso, timeZone)}`;
  return `${d < today ? "Overdue · " : ""}${day}${time}`;
}

const NO_CONNECTION = /failed to fetch|load failed|networkerror|network request failed|fetch failed/i;

const BY_CODE: [RegExp, string][] = [
  [/^(23514|22\d{3}|23502)$/, "The server didn't accept one of the values. Check them and try again."],
  [/^(PGRST30\d|bad_jwt|session_|refresh_token_)/, "Your sign-in has ended. Sign in again."],
  [/^over_/, "Too many tries. Wait a minute, then try again."],
  [/^weak_password$/, "That password is too easy to guess. Choose a stronger one."],
  [/^same_password$/, "That is already your password. Choose a new one."],
  [/^(user_already_exists|email_exists)$/, "That email already has an account. Sign in instead."],
  [/^email_address_/, "Check the email address."],
];

/** What to tell a person about a failure. Browser and server wording never reaches the screen, unless marked `plain`. */
export function errorText(e: unknown, fallback: string): string {
  if (!(e instanceof Error) || !e.message) return fallback;
  if (NO_CONNECTION.test(e.message)) return "Check your connection and try again.";
  const { code, status, plain } = e as { code?: unknown; status?: unknown; plain?: boolean };
  if (plain || (e.name !== "ApiError" && status === undefined && code === undefined)) return e.message;
  if (Number(status) >= 500) return "The server had a problem. Try again in a minute.";
  const full = /^This account has reached its limit of \d+ [a-z ]+$/.exec(e.message); // from limit_rows() in the database
  if (full) return `${full[0]}. Delete some you no longer need.`;
  const known = BY_CODE.find(([codes]) => codes.test(String(code ?? "")));
  if (known) return known[1];
  if (status === 401) return "Your sign-in has ended. Sign in again.";
  return code === "PGRST116" ? "It isn't there any more. Reload the page." : fallback;
}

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

export const EVERY: Record<Frequency, string> = { daily: "Every day", weekly: "Every week", monthly: "Every month", yearly: "Every year" };
/** "Every month on the 19th" */
export const howOften = (every: Frequency, d: LocalDate) => `${EVERY[every]}${every === "daily" ? "" : every === "weekly" ? ` on ${longDate(d).split(",")[0].split(" ")[0]}` : every === "monthly" ? ` on the ${nth(Number(d.slice(8)))}` : ` on ${shortDate(d)}`}`;
