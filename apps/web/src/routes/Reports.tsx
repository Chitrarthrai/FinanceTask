import { side } from "../lib/side";
import { pocketSpendByCategory, useBudget, useCategories, useFirstLogged, useMonthNote, useProfile, useYear } from "@financetask/api";
import { bestAndHardest, formatMoney, formatMoneyShort, fromMinor, monthName, monthTitle, monthOf } from "@financetask/core";
import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { download, toCsv } from "../lib/csv";
import { categoryColor } from "../lib/format";
import { storedUser } from "../lib/lastCopy";
import { useNoteDrafts } from "../lib/noteDrafts";
import { pocketText, reportLines, signed, yearOf } from "../lib/report";
import { useMonth } from "../lib/useMonth";
import { useOnline } from "../lib/useOnline";
import { useWide } from "../lib/useWide";
import { DemoBanner, OffInDemo, useDemo } from "../ui/Demo";
import { Icon } from "../ui/Icon";
import { MonthNav } from "../ui/MonthNav";
import { Shell } from "../ui/Shell";
import { Empty, LoadFailed, LoadingRows } from "../ui/States";
import { TransactionPanel } from "../ui/TransactionPanel";
import { MonthNote } from "./reports/Note";
import { MonthBars, MonthPaper, PaperPreview, printReport, YearPaper } from "./reports/Paper";

const card = "glass min-w-0 p-5";
const TONE = { good: "text-success", bad: "text-danger" };

export function Reports() {
  const wide = useWide();
  const [params, setParams] = useSearchParams();
  const yearly = params.get("view") === "yearly";
  const b = useBudget().data;
  const [adding, setAdding] = useState(false);
  const show = (view: string) => setParams((p) => { const n = new URLSearchParams(p); if (view === "yearly") n.set("view", view); else n.delete("view"); return n; }, { replace: true });
  const tabs = (
    <fieldset className="seg glass w-full self-start sm:w-[270px]" style={{ borderRadius: 999 }}>
      <legend className="sr-only">Report for</legend>
      {[["monthly", "Monthly"], ["yearly", "Yearly"]].map(([v, l]) => <label key={v}><input type="radio" name="report" className="sr-only" checked={(v === "yearly") === yearly} onChange={() => show(v)} />{l}</label>)}
    </fieldset>
  );
  return (
    <Shell kicker={wide ? "Money" : undefined} title={wide ? "Reports" : "Money"} onAdd={() => setAdding(true)}>
      <DemoBanner />
      {yearly ? <Yearly tabs={tabs} /> : <Monthly tabs={tabs} />}
      {adding && b && <TransactionPanel currency={b.currency} timeZone={b.timezone} onClose={() => setAdding(false)} />}
    </Shell>
  );
}

function Exports({ name, rows }: { name: string; rows: () => Record<string, unknown>[] }) {
  const demo = useDemo();
  return (
    <div className="flex flex-wrap gap-2">
      <button type="button" className="btn min-h-11!" onClick={() => printReport(name)}><Icon name="report" size={18} />Save as PDF</button>
      {demo ? <OffInDemo what="Export" why="It would download the sample data, not yours. With a free account you can export your own reports as CSV.">Export CSV</OffInDemo>
        : <button type="button" className="btn btn-outline min-h-11!" onClick={() => download(`${name}.csv`, toCsv(rows()))}><Icon name="download" size={18} />Export CSV</button>}
    </div>
  );
}

function Monthly({ tabs }: { tabs: React.ReactNode }) {
  const online = useOnline();
  const m = useMonth();
  const { b, month, past, now } = m;
  const saved = useMonthNote(month).data, typed = useNoteDrafts(storedUser()).months[month];
  const note = typed ?? saved ?? ""; // the PDF has what is on the screen, saved or not
  const name = useProfile().data?.fullName?.trim() || null;
  const list = m.transactions.data, categories = m.categories.data;
  const made = useMemo(() => (b && list && categories ? { lines: reportLines(b, categories, list, past), rows: pocketSpendByCategory(list.filter((t) => t.localDate <= b.today), categories, b.today) } : null), [b, list, categories, past]);
  const money = (v: number) => formatMoneyShort(v, b!.currency);
  const sum = made?.rows.reduce((s, r) => s + r.amount, 0) ?? 0;
  const file = `FinanceTask ${monthTitle(month)}`;
  const csv = () => [
    ...made!.lines.map((l) => ({ Part: "Summary", Line: l.name, Planned: l.planned === null ? "" : fromMinor(l.planned), Actual: l.actual === null ? "" : fromMinor(l.actual) })),
    ...made!.rows.map((r) => ({ Part: "Pocket money by category", Line: r.name, Planned: r.limit === null ? "" : fromMinor(r.limit), Actual: fromMinor(r.amount) })),
  ];
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">{tabs}{now ? <MonthNav month={month} thisMonth={m.thisMonth} onGo={m.go} /> : !m.failed && <span className="skeleton h-[52px] w-full rounded-full! lg:w-[344px]" aria-hidden="true" />}</div>
      {!b || !made ? (m.failed || !online ? <LoadFailed what="this report" error={m.error} onRetry={m.retry} /> : <LoadingRows what="this report" />) : (
        <div className="grid grid-cols-1 items-start gap-5 lg:items-stretch lg:grid-cols-[minmax(0,1fr)_300px] xl:grid-cols-[minmax(0,1fr)_360px]">
          <section className={`${card} flex flex-col`} aria-labelledby="report">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3"><h2 id="report" className="font-semibold">{monthTitle(month)}{!past && <span className="font-normal text-text2"> so far</span>}</h2><Exports name={file} rows={csv} /></div>
            <table className="w-full text-small">
              <caption className="sr-only">What was planned and what happened in {monthTitle(month)}</caption>
              <thead className="text-left text-caption text-text2 max-sm:sr-only"><tr><th className="py-2 font-medium">Line</th><th className="py-2 text-right font-medium">Planned</th><th className="py-2 text-right font-medium">Actual</th><th className="py-2 text-right font-medium">Difference</th></tr></thead>
              <tbody>{made.lines.map((l) => (
                <tr key={l.name} className="border-t border-border max-sm:grid max-sm:grid-cols-2 max-sm:gap-x-3 max-sm:py-2">
                  <th scope="row" className="py-3 text-left font-medium max-sm:py-0">{l.name}</th>
                  <td className="num amt text-right max-sm:order-2 max-sm:text-left max-sm:text-caption max-sm:text-text2">{l.planned === null ? "—" : <><span className="sm:hidden">Planned </span>{money(l.planned)}</>}</td>
                  <td className="num amt text-right max-sm:order-1 max-sm:font-semibold">{l.actual === null ? "—" : money(l.actual)}</td>
                  <td className={`num amt text-right max-sm:order-3 max-sm:text-caption ${l.tone ? TONE[l.tone] : "text-text2"}`}>{l.diff}</td>
                </tr>
              ))}</tbody>
            </table>
            <h3 className="mb-2 mt-5 font-semibold">Pocket money by category</h3>
            {made.rows.length === 0 ? <p className="text-small text-text2">Nothing spent{past ? " that month" : " yet"}.</p> : <Breakdown rows={made.rows} total={sum} money={money} />}
          </section>
          <div ref={side} className="side flex min-w-0 flex-col gap-5">
            <MonthNote key={month} month={month} />
            <PaperPreview><MonthPaper b={b} month={month} past={past} name={name} lines={made.lines} rows={made.rows} note={note} /></PaperPreview>
          </div>
        </div>
      )}
    </>
  );
}

const Breakdown = ({ rows, total, money }: { rows: { id: string | null; name: string; color: string | null; amount: number }[]; total: number; money: (v: number) => string }) => (
  <ul className="grid flex-1 content-between grid-cols-[minmax(0,104px)_minmax(0,1fr)_auto_auto] gap-3">{rows.map((r) => (
    <li key={r.id ?? "none"} className="col-span-full grid grid-cols-subgrid items-center text-[13px]">
      <span className="flex min-w-0 items-center gap-2"><span className="bead size-3" style={{ "--c": categoryColor(r.color) } as React.CSSProperties} aria-hidden="true" /><span className="truncate font-medium" title={r.name}>{r.name}</span></span>
      <span className="h-2 overflow-hidden rounded-r-[4px] bg-(--track)" aria-hidden="true"><span className="block h-full rounded-r-[4px]" style={{ width: `${(r.amount / rows[0].amount) * 100}%`, background: categoryColor(r.color) }} /></span>
      <span className="num amt text-right font-semibold">{money(r.amount)}</span>
      <span className="num text-right text-text2">{Math.round((r.amount / total) * 100)}%</span>
    </li>
  ))}</ul>
);

function Yearly({ tabs }: { tabs: React.ReactNode }) {
  const online = useOnline();
  const [params, setParams] = useSearchParams();
  const budget = useBudget(), categories = useCategories(), first = useFirstLogged();
  const b = budget.data;
  const name = useProfile().data?.fullName?.trim() || null;
  const thisYear = b?.today.slice(0, 4) ?? String(new Date().getFullYear());
  const from = first.data?.slice(0, 4) ?? thisYear;
  const asked = params.get("year") ?? "", year = /^\d{4}$/.test(asked) && asked <= thisYear && asked >= "2000" ? asked : thisYear;
  const list = useYear(b ? year : null);
  const go = (n: number) => setParams((p) => { const q = new URLSearchParams(p); q.set("year", String(Number(year) + n)); return q; });
  const y = useMemo(() => (b && categories.data && list.data ? yearOf(year, b.plan, categories.data, list.data, b.today) : null), [b, categories.data, list.data, year]);
  const all = [budget, categories, list], failed = all.find((q) => q.isError && !q.data);
  const nav = (
    <nav aria-label="Year" className="glass flex h-[52px] items-center gap-1 self-start p-1 max-lg:w-full max-lg:justify-between" style={{ borderRadius: 999 }}>
      <button type="button" className="round" disabled={year <= from} aria-label={`Previous year, ${Number(year) - 1}`} onClick={() => go(-1)}><Icon name="back" /></button>
      <span className="flex items-center gap-2 px-3" aria-live="polite"><b className="font-display text-[16px] font-semibold">{year}</b>{year === thisYear && <span className="tag" style={{ "--tone": "var(--color-success)" } as React.CSSProperties}>● Not finished</span>}</span>
      <button type="button" className="round" disabled={year >= thisYear} aria-label={`Next year, ${Number(year) + 1}`} onClick={() => go(1)}><Icon name="next" /></button>
    </nav>
  );
  const body = () => {
    if (!b || !y) return failed || !online ? <LoadFailed what="this report" error={failed?.error} onRetry={() => { for (const q of all) if (!q.data) void q.refetch(); }} /> : <LoadingRows what="this report" />;
    const money = (v: number) => formatMoneyShort(v, b.currency), open = year === thisYear;
    const rows = y.months.filter((m) => !m.empty), picks = bestAndHardest(y.months);
    if (rows.length === 0) return <Empty title={`Nothing was logged in ${year}`}>{year > from || year < thisYear ? "Pick another year above." : "The year fills up as you log what comes in and what you spend."}</Empty>;
    const begins = first.data && first.data.slice(0, 4) === year ? monthOf(first.data) : null;
    return (
      <>
        <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-5">
          {([["Income", money(y.income)], ["Spent", money(y.spent), "Bills included"], ["Saved", signed(y.saved, money), "Income minus spent"], ["Under budget", y.full ? `${y.under} of ${y.full}` : "None yet", y.full === 1 ? "Full month" : "Full months"]] as [string, string, string?][]).map(([k, v, n]) => (
            <div key={k} className="glass flex min-w-0 flex-col gap-1 p-4 lg:p-5"><dt className="text-[13px] text-text2">{k}</dt><dd className="flex flex-col gap-1"><span className="amt wrap-anywhere font-display text-[20px] font-semibold tracking-tight lg:text-[26px]">{v}</span>{n && <span className="text-caption text-text2">{n}</span>}</dd></div>
          ))}
        </dl>
        <div className="grid grid-cols-1 items-start gap-5 lg:items-stretch lg:grid-cols-[minmax(0,1fr)_300px] xl:grid-cols-[minmax(0,1fr)_360px]">
          <div className="flex min-w-0 flex-col gap-5 lg:[&>:last-child]:flex-1">
            <section className={card} aria-labelledby="per-month">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-3"><h2 id="per-month" className="font-semibold">Spent each month</h2><Exports name={`FinanceTask ${year}`} rows={() => rows.map((m) => ({ Month: monthTitle(m.month), Income: fromMinor(m.income), Spent: fromMinor(m.spent), Saved: fromMinor(m.saved), "Pocket money left": m.left === null ? "" : fromMinor(m.left) }))} /></div>
              <MonthBars months={y.months} className="amt w-full" money={money} />
              <p className="mt-2 text-caption text-text2">{open && `Dashed bar: ${monthName(monthOf(b.today))} so far. `}{begins && begins > `${year}-01` && `You logged your first entry in ${monthName(begins)}.`}</p>
            </section>
            <section className={card} aria-label={`${year} by month`}>
              <table className="w-full text-small">
                <caption className="sr-only">{year} by month</caption>
                <thead className="text-caption text-text2 max-sm:sr-only"><tr><th className="py-2 text-left font-medium">Month</th>{["Income", "Spent", "Saved", "Pocket money"].map((h) => <th key={h} className="py-2 text-right font-medium">{h}</th>)}</tr></thead>
                <tbody>{rows.map((m) => (
                  <tr key={m.month} className="border-t border-border max-sm:grid max-sm:grid-cols-2 max-sm:gap-x-3 max-sm:py-2">
                    <th scope="row" className="py-3 text-left font-semibold max-sm:py-0">{monthName(m.month)}{!m.closed && <span className="font-normal text-text2"> so far</span>}</th>
                    <td className="num amt text-right max-sm:order-2 max-sm:text-left max-sm:text-caption max-sm:text-text2"><span className="sm:hidden">In </span>{money(m.income)}</td><td className="num amt text-right max-sm:order-4 max-sm:text-left max-sm:text-caption max-sm:text-text2"><span className="sm:hidden">Out </span>{money(m.spent)}</td><td className={`num amt text-right max-sm:order-1 ${m.saved < 0 ? "text-danger" : ""}`}><span className="sm:hidden">Saved </span>{signed(m.saved, money)}</td>
                    <td className={`num amt text-right max-sm:order-3 max-sm:text-caption ${m.left === null ? "text-text2" : m.left < 0 ? "text-danger" : "text-success"}`}>{pocketText(m, money)}</td>
                  </tr>
                ))}</tbody>
              </table>
            </section>
            <section className={`${card} flex flex-col`} aria-labelledby="year-categories"><h2 id="year-categories" className="mb-3 font-semibold">Categories over the year</h2>{y.categories.length ? <Breakdown rows={y.categories} total={y.spent} money={money} /> : <p className="text-small text-text2">Nothing spent.</p>}</section>
          </div>
          <div ref={side} className="side flex min-w-0 flex-col gap-5">
            {picks && ([["Best month", picks.best], ["Hardest month", picks.hardest]] as const).map(([k, m]) => (
              <section key={k} className={card} aria-label={k}><p className="text-caption text-text2">{k}</p><p className="font-display text-[20px] font-semibold">{monthName(m.month)}</p><p className="amt text-caption text-text2">{m.saved < 0 ? `Spent ${money(-m.saved)} more than came in` : `Saved ${formatMoney(m.saved, b.currency)}`}{m.left !== null && ` · ${m.left < 0 ? `pocket money ${money(-m.left)} over` : `${m.daysUnder} days under budget`}`}</p></section>
            ))}
            <PaperPreview><YearPaper year={year} y={y} name={name} open={open} money={money} currency={b.currency} rows={rows} /></PaperPreview>
          </div>
        </div>
      </>
    );
  };
  return <><div className="flex flex-wrap items-center justify-between gap-3">{tabs}{b && nav}</div>{body()}</>;
}
