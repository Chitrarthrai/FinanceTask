import type { BudgetResult } from "./budget";
import { fromLocalDateTime, toLocalDate, toLocalTime, type LocalDate } from "./dates";
import { guessCategory } from "./guess";
import { addDays, weekdayDate } from "./labels";
import { formatMoney, parseAmount, type CurrencyCode, type Minor } from "./money";
import type { TaskInput, TransactionInput } from "./schemas";
import { dueText, toDue } from "./tasks";

/** What the assistant suggests. Nothing is saved until the person confirms it. */
export interface Proposal { kind: "expense" | "income" | "task"; title: string; amount?: string; category?: string; date?: LocalDate; time?: string }

interface Entry { title: string; type: "expense" | "income"; amount: Minor; categoryId: string | null; localDate: LocalDate; reviewStatus: string }
interface Group { id: string; name: string; kind: string; monthlyLimit?: Minor | null }
interface Now extends BudgetResult { today: LocalDate; timezone: string; currency: CurrencyCode; settings: { emergencyFund: Minor } }

const LINES = 25, SIZE = 7_500;
/** The numbers the assistant may use, worked out by the app itself. This is all that is sent besides the question. */
export function aiFacts(b: Now, categories: Group[], month: Entry[], tasks: { title: string; dueAt: string | null; status: string }[]): string {
  const money = (v: Minor) => formatMoney(v, b.currency);
  const real = month.filter((t) => t.reviewStatus === "approved"), spent = real.filter((t) => t.type === "expense");
  const sum = (list: Entry[]) => list.reduce((s, t) => s + t.amount, 0);
  const groups = categories.filter((c) => c.kind !== "income").map((c) => ({ c, v: sum(spent.filter((t) => t.categoryId === c.id)) })).sort((x, y) => y.v - x.v);
  const bare = sum(spent.filter((t) => t.categoryId === null));
  const open = tasks.filter((t) => t.status === "todo" || t.status === "in_progress");
  const one = (s: string) => s.replace(/\s+/g, " ").slice(0, 80);
  const lines = [
    `Today: ${weekdayDate(b.today)} (${b.today}). Time zone ${b.timezone}. Currency ${b.currency}.`,
    ...(b.health === "unconfigured" ? ["The budget isn't set up yet."] : [
      `Left to spend today: ${money(b.remainingToday)} of ${money(b.dailyAllowance)}. Spent today: ${money(b.spentToday)}.`,
      `Pocket money this month: ${money(b.pool)}, left ${money(b.poolRemaining)}, ${b.daysRemaining} days left counting today. Each day from tomorrow: ${money(b.tomorrowAllowance)} if nothing more is spent today.`,
      `Savings planned this month: ${money(b.savings)}. Emergency fund left: ${money(b.emergencyRemaining)}, used ${money(b.emergencyUsed)}.`,
    ]),
    `All money logged this month: income ${money(sum(real.filter((t) => t.type === "income")))}, spent ${money(sum(spent))}.`,
    `Spent this month by category (limit):`,
    ...groups.map(({ c, v }) => `- ${one(c.name)}: ${money(v)}${c.monthlyLimit ? ` (${money(c.monthlyLimit)})` : ""}`),
    ...(bare > 0 ? [`- without a category: ${money(bare)}`] : []),
    `Income categories: ${categories.filter((c) => c.kind === "income").map((c) => one(c.name)).join(", ") || "none"}`,
    `Open tasks: ${open.length}`,
    ...open.slice(0, LINES).map((t) => `- ${one(t.title)}: ${t.dueAt ? `due ${dueText(t.dueAt, b.timezone, b.today)}` : "no date"}`),
    `Latest expenses and income this month:`,
    ...[...real].sort((x, y) => (x.localDate < y.localDate ? 1 : -1)).slice(0, LINES).map((t) => `- ${t.localDate} ${one(t.title)}: ${t.type === "income" ? "+" : ""}${money(t.amount)}`),
  ];
  let out = "";
  for (const line of lines) { if (out.length + line.length > SIZE) break; out += `${line}\n`; }
  return out.trim();
}

interface Context { today: LocalDate; timezone: string; now: Date; categories: Group[]; past: Parameters<typeof guessCategory>[2] }
export type Ready = { kind: "money"; input: TransactionInput; date: LocalDate; category: Group | null } | { kind: "task"; input: TaskInput; date: LocalDate | null };
/** The form of a proposal that can be saved, or null when it can't. */
export function readyToSave(p: Proposal, { today, timezone, now, categories, past }: Context): Ready | null {
  if (p.kind === "task") {
    const date = p.date ?? (p.time ? today : null);
    const dueAt = toDue(date ?? "", p.time, timezone);
    return { kind: "task", date, input: { title: p.title, status: "todo", priority: "medium", dueAt, repeat: "none", remindMinutesBefore: dueAt ? 0 : null, categoryId: null, tags: [] } };
  }
  const amount = parseAmount(p.amount ?? "");
  if (amount === null || amount <= 0) return null;
  const type = p.kind, options = categories.filter((c) => (c.kind === "income") === (type === "income"));
  const named = options.find((c) => c.name.trim().toLowerCase() === p.category?.trim().toLowerCase());
  const id = named?.id ?? guessCategory(p.title, type, past, options), category = options.find((c) => c.id === id) ?? null;
  // Money can't be spent in the future: a date to come, or one from years ago that was misread, becomes today and is shown as such.
  const date = p.date && p.date <= today && p.date > addDays(today, -730) ? p.date : today;
  const time = p.time ?? (date === today ? toLocalTime(now, timezone) : "12:00");
  const at = fromLocalDateTime(date, time, timezone);
  return { kind: "money", date, category, input: { type, amount, title: p.title, categoryId: category?.id ?? null, occurredAt: Date.parse(at) > now.getTime() && toLocalDate(now, timezone) === date ? now.toISOString() : at } };
}

/** What confirming does to today, if anything. */
export function effectOn(ready: Ready, b: Now): string | null {
  if (ready.kind !== "money" || ready.input.type !== "expense" || ready.date !== b.today || (ready.category && ready.category.kind !== "pocket") || b.health === "unconfigured") return null;
  const after = b.remainingToday - ready.input.amount, show = (v: Minor) => (v < 0 ? `${formatMoney(-v, b.currency)} over` : formatMoney(v, b.currency));
  return `Today's left goes from ${show(b.remainingToday)} to ${show(after)}.`;
}
