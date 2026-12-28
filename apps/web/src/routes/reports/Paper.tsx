import type { BudgetData, CategorySpend } from "@financetask/api";
import { clock, daysUnderBudget, formatMoneyShort, monthName, monthTitle, percentOf, settingsOn, shortDate, weekdayDate, type BudgetLine, type TimelineDay, type YearMonth, spentBeforeBudget } from "@financetask/core";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { categoryColor } from "../../lib/format";
import { usePrefs } from "../../lib/prefs";
import { pocketText, signed, type Line, type Year } from "../../lib/report";

/** Opens the browser's print window, where a report is saved as PDF. The file is named after the report. */
export function printReport(name: string) {
  const title = document.title;
  document.title = name;
  window.addEventListener("afterprint", () => { document.title = title; }, { once: true });
  window.print();
}

/** What fits on an A4 page between its margins, in CSS pixels. */
const PAGE = 1017;

/** The report twice: small as a preview, and on its own for the printer. */
export function PaperPreview({ children }: { children: ReactNode }) {
  const hidden = usePrefs()[0].privacy;
  const sheet = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState(false);
  useEffect(() => { setMore((sheet.current?.offsetHeight ?? 0) > PAGE); }, [children]);
  return (
    <section aria-label="PDF preview" className="glass flex flex-col gap-2.5 p-5">
      <h2 className="font-semibold">PDF preview</h2>
      <div aria-hidden="true" inert className="@container aspect-[210/297] w-full overflow-hidden rounded-xl border border-border bg-white">
        <div className="paper h-[1123px] w-[794px] origin-top-left p-[53px]" style={{ transform: "scale(calc(100cqw / 794px))", filter: hidden ? "blur(16px)" : undefined }}><div ref={sheet}>{children}</div></div>
      </div>
      <p className="text-caption text-text2">{hidden ? "Blurred while amounts are hidden. The PDF shows them. " : more ? "This is the first page; the rest goes on the next ones. " : ""}A4, always on white. In the window that opens, choose “Save as PDF”.</p>
      {createPortal(<div className="print-only paper">{children}</div>, document.body)}
    </section>
  );
}

const Heading = ({ kind, title, sub, right }: { kind: string; title: string; sub: string; right?: [string, string] }) => (
  <header className="mb-5 flex items-end justify-between gap-6 border-b-2 border-[#1f1b16] pb-3.5">
    <div className="min-w-0"><p className="font-mono text-[10.5px] tracking-widest">FINANCETASK · {kind}</p><p className="paper-title">{title}</p><p className="soft wrap-anywhere">{sub}</p></div>
    {right && <div className="flex-none text-right"><p className="soft">{right[0]}</p><p className="font-display text-[26px] font-semibold leading-tight">{right[1]}</p></div>}
  </header>
);
const Boxes = ({ items }: { items: [string, string, string?][] }) => (
  <div className="mb-5 grid grid-cols-4 gap-3">{items.map(([k, v, n]) => <div key={k} className="rounded-xl border border-[#ddd3c2] px-3 py-2.5"><p className="soft text-[10.5px]">{k}</p><p className="font-display text-[18px] font-semibold">{v}</p>{n && <p className="soft text-[10px]">{n}</p>}</div>)}</div>
);
const Dot = ({ color }: { color: string | null }) => <i className="mr-2 inline-block size-2 rounded-full" style={{ background: categoryColor(color) }} />;
const Foot = ({ children }: { children: ReactNode }) => <p className="soft mt-6 border-t border-[#ddd3c2] pt-2.5 text-[10px]">{children}</p>;

/** Bars per day with the allowance as a dashed line. Days over it are striped, so black and white shows it too. */
function Days({ days }: { days: TimelineDay[] }) {
  const id = useId();
  const W = 684, H = 120, step = W / days.length, top = Math.max(1, ...days.map((d) => Math.max(d.spent ?? 0, d.allowance))), y = (v: number) => H - (v / top) * (H - 6);
  return (
    <svg viewBox={`0 0 ${W} ${H + 16}`} className="w-full" role="img" aria-label="Spending per day against the allowance">
      <defs><pattern id={id} width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="5" height="5" fill="#8a5a00" /><rect width="1.6" height="5" fill="#fff" /></pattern></defs>
      {days.map((d, i) => d.spent ? <rect key={d.date} x={i * step + 2} width={step - 4} y={y(d.spent)} height={H - y(d.spent)} fill={!d.noBudget && d.spent > d.allowance ? `url(#${id})` : "#2b5f8c"} /> : null)}
      <line x1="0" x2={W} y1={H} y2={H} stroke="#b9ad99" />
      <polyline points={days.flatMap((d, i) => (d.noBudget ? [] : `${(i + 0.5) * step},${y(d.allowance)}`)).join(" ")} fill="none" stroke="#1f1b16" strokeWidth="1.2" strokeDasharray="5 3" />
      {days.map((d, i) => ((i % 5 === 0 && i < days.length - 2) || i === days.length - 1) && <text key={d.date} x={(i + 0.5) * step} y={H + 13} textAnchor="middle" fontSize="9" fill="#5c5348">{i + 1}</text>)}
    </svg>
  );
}

export function MonthPaper({ b, month, past, name, lines, rows, note }: { b: BudgetData; month: string; past: boolean; name: string | null; lines: Line[]; rows: CategorySpend[]; note: string }) {
  const money = (v: number) => formatMoneyShort(v, b.currency), s = settingsOn(b.plan, b.today), budgeted = b.health !== "unconfigured";
  const n = Number(b.today.slice(8)), spent = b.spentBeforeToday + b.spentToday, income = lines[0].actual ?? 0;
  const closed = b.timeline.filter((d) => !d.noBudget && (past || d.date < b.today)), gone = spentBeforeBudget(b.plan, b.today), sum = rows.reduce((t, r) => t + r.amount, 0), limits = rows.reduce((t, r) => t + (r.limit ?? 0), 0);
  const named = (ls: BudgetLine[]) => ls.map((l) => `${l.name} ${money(l.amount)}`).join(" · ");
  const now = new Date().toISOString();
  return (
    <>
      <Heading kind="MONTHLY REPORT" title={monthTitle(month)} sub={`${name ? `${name} · ` : ""}${past ? `1 to ${n} ${monthName(month)}` : `1 to ${n} ${monthName(month)}, not finished`} · made ${weekdayDate(toDay(now, b.timezone))}, ${clock(now, b.timezone)}`} right={budgeted ? [b.poolRemaining < 0 ? "Over the pocket money by" : "Pocket money left", money(Math.abs(b.poolRemaining))] : undefined} />
      <Boxes items={[["Income", money(income)], ["Spent (pocket)", money(spent), `${n} ${n === 1 ? "day" : "days"} · ${money(Math.round(spent / n))} a day`], ["Savings planned", budgeted ? money(b.savings) : "—", budgeted ? `${Math.round((b.savings / s.monthlySalary) * 100)}% of salary` : undefined], past ? ["Days under budget", budgeted ? `${daysUnderBudget(closed)} of ${closed.length}` : "—"] : ["Left today", budgeted ? money(Math.max(0, b.remainingToday)) : "—", budgeted ? `of ${money(b.dailyAllowance)}` : undefined]]} />
      <section className="keep mb-5"><h2>Spending per day</h2><Days days={b.timeline} />{budgeted && <p className="soft mt-1 text-[10.5px]">Striped: over that day's allowance. Dashed line: the allowance. {daysUnderBudget(closed)} of {closed.length} closed days were under budget.</p>}</section>
      <div className="grid grid-cols-2 items-start gap-7">
        <section><h2>Summary</h2><table><thead><tr><th>Line</th><th>Planned</th><th>Actual</th></tr></thead><tbody>{lines.map((l) => <tr key={l.name}><td>{l.name}{l.name === "Fixed costs" && s.fixed.length > 0 ? <span className="soft block text-[10px]">{named(s.fixed)}</span> : l.name === "Changing bills" && s.variable.length > 0 ? <span className="soft block text-[10px]">{named(s.variable)}</span> : null}</td><td>{l.planned === null ? "—" : money(l.planned)}</td><td>{l.actual === null ? "—" : money(l.actual)}</td></tr>)}</tbody></table></section>
        <section><h2>Pocket money by category</h2><table><thead><tr><th>Category</th><th>Spent</th><th>Limit</th><th>Used</th></tr></thead><tbody>{rows.map((r) => <tr key={r.id ?? "none"}><td><Dot color={r.color} />{r.name}</td><td>{money(r.amount)}</td><td>{r.limit ? money(r.limit) : "—"}</td><td>{r.limit ? `${percentOf(r.amount, r.limit)}%` : "—"}</td></tr>)}{gone > 0 && <tr><td>Before the budget was set up</td><td>{money(gone)}</td><td>—</td><td>—</td></tr>}<tr className="font-semibold"><td>Total</td><td>{money(sum + gone)}</td><td>{limits ? money(limits) : "—"}</td><td /></tr></tbody></table></section>
      </div>
      {note.trim() && <section className="mt-5"><h2>Notes</h2><p className="wrap-anywhere whitespace-pre-wrap">{note.trim()}</p></section>}
      <Foot>Amounts in {b.currency}. Pocket money is salary minus fixed costs, estimates for changing bills, and savings.</Foot>
    </>
  );
}
const toDay = (iso: string, timeZone: string) => new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));

/** Spending per month. The unfinished month has a dashed outline. */
export function MonthBars({ months, className, color = "var(--color-primary)", ink = "var(--color-text2)", money }: { months: YearMonth[]; className?: string; color?: string; ink?: string; money: (v: number) => string }) {
  const hidden = usePrefs()[0].privacy;
  const W = 640, H = 140, step = W / 12, top = Math.max(1, ...months.map((m) => m.spent));
  return (
    <svg viewBox={`0 0 ${W} ${H + 20}`} className={className} role="img" aria-label={hidden ? "Spent each month" : `Spent each month: ${months.filter((m) => !m.empty).map((m) => `${monthName(m.month)} ${money(m.spent)}`).join(", ")}`}>
      {months.map((m, i) => {
        const h = (m.spent / top) * (H - 4), w = 24, x = (i + 0.5) * step - w / 2;
        if (h < 1) return null;
        const r = Math.min(4, h), d = `M${x} ${H}V${H - h + r}Q${x} ${H - h} ${x + r} ${H - h}H${x + w - r}Q${x + w} ${H - h} ${x + w} ${H - h + r}V${H}Z`;
        return <path key={m.month} d={d} fill={color} fillOpacity={m.closed ? 1 : 0.2} stroke={m.closed ? "none" : color} strokeWidth="1.5" strokeDasharray="4 3">{!hidden && <title>{monthTitle(m.month)}: {money(m.spent)}{m.closed ? "" : " so far"}</title>}</path>;
      })}
      <line x1="0" x2={W} y1={H} y2={H} stroke={ink} strokeOpacity="0.5" />
      {Array.from({ length: 12 }, (_, i) => <text key={i} x={(i + 0.5) * step} y={H + 15} textAnchor="middle" fontSize="12" fill={ink}>{shortDate(`2026-${String(i + 1).padStart(2, "0")}-01`).slice(2)}</text>)}
    </svg>
  );
}

export function YearPaper({ year, y, name, open, money, currency, rows }: { year: string; y: Year; name: string | null; open: boolean; money: (v: number) => string; currency: string; rows: YearMonth[] }) {
  return (
    <>
      <Heading kind="YEARLY REPORT" title={year} sub={`${name ? `${name} · ` : ""}${open ? "Not finished: this month is still open" : "All twelve months"}`} />
      <Boxes items={[["Income", money(y.income)], ["Spent", money(y.spent), "Bills included"], ["Saved", signed(y.saved, money), "Income minus spent"], ["Under budget", y.full ? `${y.under} of ${y.full}` : "—", "Full months"]]} />
      <section className="keep mb-5"><h2>Spent each month</h2><MonthBars months={y.months} color="#2b5f8c" ink="#5c5348" className="w-full" money={money} /></section>
      <div className="grid grid-cols-[1.7fr_1fr] items-start gap-7">
      <section><h2>By month</h2><table><thead><tr><th>Month</th><th>Income</th><th>Spent</th><th>Saved</th><th>Pocket money</th></tr></thead><tbody>{rows.map((m) => <tr key={m.month}><td>{monthName(m.month)}{!m.closed && " (so far)"}</td><td>{money(m.income)}</td><td>{money(m.spent)}</td><td>{signed(m.saved, money)}</td><td>{pocketText(m, money)}</td></tr>)}</tbody></table></section>
      <section><h2>Categories over the year</h2><table><tbody>{y.categories.map((c) => <tr key={c.id ?? "none"}><td><Dot color={c.color} />{c.name}</td><td>{money(c.amount)}</td><td>{Math.round((c.amount / y.spent) * 100)}%</td></tr>)}</tbody></table></section>
      </div>
      <Foot>Amounts in {currency}.{rows.length < y.months.length && " Months with nothing logged and no budget are left out."}</Foot>
    </>
  );
}
