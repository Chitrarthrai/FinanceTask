import type { SpendEntry } from "./budget";
import { monthRange, type LocalDate } from "./dates";
import { addDays, monthName, shortDate } from "./labels";
import { formatMoneyShort, type CurrencyCode, type Minor } from "./money";
import { budgetOn, planTimeline, type BudgetVersion } from "./plan";
import { daysUnderBudget, type TimelineDay } from "./timeline";

/** Whole percent, rounded down: 99.6% of a limit is not yet all of it. The same everywhere, so two pages never disagree. */
export const percentOf = (part: Minor, whole: Minor): number => (whole ? Math.floor((part * 100) / whole) : 0);

export interface Spending { id: string | null; name: string; color: string | null; amount: Minor; limit: Minor | null }
export interface Change extends Spending { before: Minor; /** Null when nothing was spent on it before. */ percent: number | null }

/** Every category that had spending in either month, biggest first. */
export function compareSpending(now: Spending[], before: Spending[]): Change[] {
  const was = new Map(before.map((r) => [r.id, r.amount]));
  const gone = before.filter((r) => !now.some((n) => n.id === r.id)).map((r) => ({ ...r, amount: 0 }));
  return [...now, ...gone]
    .map((r) => { const b = was.get(r.id) ?? 0; return { ...r, before: b, percent: b ? Math.round(((r.amount - b) / b) * 100) : null }; })
    .sort((a, b) => Math.max(b.amount, b.before) - Math.max(a.amount, a.before));
}

/** The longest run of days that closed within their allowance. */
export function bestRun(closed: TimelineDay[]): { days: number; from: LocalDate; to: LocalDate } | null {
  let best: { days: number; from: LocalDate; to: LocalDate } | null = null, run = 0;
  for (const d of closed) {
    run = daysUnderBudget([d]) ? run + 1 : 0;
    if (run > (best?.days ?? 0)) best = { days: run, from: addDays(d.date, 1 - run), to: d.date };
  }
  return best;
}

export interface Insight { tone: "warn" | "good" | "plain"; title: string; detail: string }
const weekend = (d: LocalDate) => [0, 6].includes(new Date(`${d}T00:00:00Z`).getUTCDay());

/** What stands out in a month, at most three things, each a plain sum over what was logged. */
export function insights({ month, open, days, changes, compared, topShop, currency }: {
  month: string; /** The month isn't over. */ open: boolean; days: TimelineDay[]; changes: Change[]; /** There is an earlier month to compare with. */ compared: boolean;
  /** The shop that took most of a category, if one did. */ topShop: (id: string | null) => { name: string; amount: Minor } | null; currency: CurrencyCode;
}): Insight[] {
  const money = (m: Minor) => formatMoneyShort(m, currency), prev = monthName(addDays(`${month}-01`, -1).slice(0, 7));
  const out: Insight[] = [];
  const seen = days.filter((d) => d.spent !== null), closed = open ? seen.slice(0, -1) : seen;
  const total = seen.reduce((s, d) => s + d.spent!, 0);
  const big = (c: Change) => Math.abs(c.amount - c.before) >= total * 0.02;
  if (compared) {
    const up = changes.filter((c) => c.percent !== null && c.percent >= 10 && big(c)).sort((a, b) => b.amount - b.before - (a.amount - a.before))[0];
    if (up) {
      const shop = topShop(up.id);
      out.push({ tone: "warn", title: `${up.name} is ${up.percent}% higher than ${prev}`, detail: `${money(up.amount)} against ${money(up.before)}.${shop ? ` ${shop.name} is ${money(shop.amount)} of it.` : ""}` });
    }
  }
  const near = changes.filter((c) => c.limit && c.amount / c.limit >= 0.85).sort((a, b) => b.amount / b.limit! - a.amount / a.limit!)[0];
  if (out.length === 0 && near) out.push({ tone: "warn", title: `${near.name} is at ${percentOf(near.amount, near.limit!)}% of its limit`, detail: `${money(near.amount)} of ${money(near.limit!)}${open ? `, with ${days.length - seen.length} ${days.length - seen.length === 1 ? "day" : "days"} to come` : ""}.` });
  const planned = closed.filter((d) => !d.noBudget); // days before the first budget had nothing to stay under
  if (planned.length >= 3) {
    const under = daysUnderBudget(planned), run = bestRun(planned);
    out.push({ tone: under * 2 >= planned.length ? "good" : "plain", title: `${under} of ${planned.length} days closed under budget`, detail: run && run.days > 1 ? `Best run: ${run.days} days, ${shortDate(run.from)} to ${shortDate(run.to)}.` : "No two days in a row yet." });
  }
  if (compared) {
    const down = changes.filter((c) => c.percent !== null && c.percent <= -10 && big(c)).sort((a, b) => a.amount - a.before - (b.amount - b.before))[0];
    if (down) out.push({ tone: "good", title: `${down.name} is down ${-down.percent!}%`, detail: `${money(down.before - down.amount)} less than ${prev}${open ? " so far" : ""}.` });
  }
  const free = seen.filter((d) => weekend(d.date)), share = total ? free.reduce((s, d) => s + d.spent!, 0) / total : 0;
  if (out.length < 3 && share >= 0.35 && free.length >= 2) out.push({ tone: "plain", title: `Weekends took ${Math.round(share * 100)}% of your spending`, detail: `${free.length} of the ${seen.length} days.` });
  return out.slice(0, 3);
}

/** One logged amount, as a year needs it. */
export interface YearEntry { localDate: LocalDate; amount: Minor; income: boolean; spend: SpendEntry }
export interface YearMonth { month: string; income: Minor; spent: Minor; saved: Minor; /** What was left of the pocket money, below 0 when it went over; null without a budget. */ left: Minor | null; daysUnder: number; closed: boolean; /** Nothing was logged and there was no budget. */ empty: boolean }

/** A year, month by month, up to `today`. */
export function yearMonths(year: string, plan: BudgetVersion[], entries: YearEntry[], today: LocalDate): YearMonth[] {
  return Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, "0")}`).filter((m) => m <= today.slice(0, 7)).map((month) => {
    const { end } = monthRange(month), closed = end < today, day = closed ? end : today;
    const own = entries.filter((e) => e.localDate.slice(0, 7) === month && e.localDate <= day);
    const sum = (income: boolean) => own.filter((e) => e.income === income).reduce((s, e) => s + e.amount, 0);
    const spends = own.filter((e) => !e.income).map((e) => e.spend), b = budgetOn(plan, spends, day), none = b.health === "unconfigured";
    const income = sum(true), spent = sum(false);
    return { month, income, spent, saved: income - spent, left: none ? null : b.poolRemaining, daysUnder: none ? 0 : daysUnderBudget(planTimeline(plan, spends, day).filter((d) => closed || d.date < day)), closed, empty: own.length === 0 && none };
  });
}

/** The two finished months worth naming, once there are two to choose from. */
export function bestAndHardest(months: YearMonth[]): { best: YearMonth; hardest: YearMonth } | null {
  const done = months.filter((m) => m.closed && !m.empty && m.income + m.spent > 0);
  if (done.length < 2) return null;
  const best = done.reduce((a, m) => (m.saved > a.saved ? m : a));
  const rest = done.filter((m) => m !== best), over = rest.filter((m) => m.left !== null && m.left < 0);
  return { best, hardest: over.length ? over.reduce((a, m) => (m.left! < a.left! ? m : a)) : rest.reduce((a, m) => (m.saved < a.saved ? m : a)) };
}
