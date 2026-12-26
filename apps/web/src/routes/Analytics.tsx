import { pocketSpendByCategory, useTransactions, type Transaction } from "@financetask/api";
import { compareSpending, daysUnderBudget, formatMoneyShort, heroView, insights, monthName, nth, percentOf, settingsOn, shiftMonth, type LocalDate } from "@financetask/core";
import { useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { categoryColor } from "../lib/format";
import { usePrefs } from "../lib/prefs";
import { useMonth } from "../lib/useMonth";
import { useOnline } from "../lib/useOnline";
import { useWide } from "../lib/useWide";
import { DemoBanner } from "../ui/Demo";
import { Icon } from "../ui/Icon";
import { MilkyWay } from "../ui/MilkyWay";
import { MonthNav } from "../ui/MonthNav";
import { Shell } from "../ui/Shell";
import { LoadFailed, LoadingRows } from "../ui/States";
import { Timeline } from "../ui/Timeline";
import { TransactionPanel } from "../ui/TransactionPanel";

const card = "glass min-w-0 p-5";
const TONE = { warn: ["warn", "var(--color-warning)"], good: ["check", "var(--color-success)"], plain: ["money", "var(--color-text2)"] } as const;

/** The shop that took most of a category: at least two payments and a third of the money. */
function topShop(list: Transaction[], id: string | null) {
  const own = list.filter((t) => t.categoryId === id && t.type === "expense" && t.reviewStatus === "approved");
  const shops = new Map<string, { name: string; amount: number; count: number }>();
  for (const t of own) {
    // "Swiggy · dinner" and "Swiggy · lunch" are one shop.
    const name = t.title.split(" · ")[0].trim(), key = name.toLowerCase(), s = shops.get(key) ?? { name, amount: 0, count: 0 };
    shops.set(key, { ...s, amount: s.amount + t.amount, count: s.count + 1 });
  }
  const top = [...shops.values()].sort((a, b) => b.amount - a.amount)[0];
  return top && top.count > 1 && top.amount * 3 >= own.reduce((s, t) => s + t.amount, 0) ? top : null;
}

export function Analytics() {
  const wide = useWide();
  const online = useOnline();
  const m = useMonth();
  const { month, past, now, b } = m;
  const prev = shiftMonth(month, -1);
  const last = useTransactions(prev);
  const hidden = usePrefs()[0].privacy;
  const [adding, setAdding] = useState(false);
  const [picked, setPicked] = useState<LocalDate>();
  const day = b?.today;
  const categories = m.categories.data, list = m.transactions.data;

  const rows = useMemo(() => (day && categories && list ? pocketSpendByCategory(list.filter((t) => t.localDate <= day), categories, day) : null), [day, categories, list]);
  // An unfinished month is compared with the same days of the one before, in the groups the categories have now.
  const before = useMemo(() => (day && categories && last.data ? pocketSpendByCategory(past ? last.data : last.data.filter((t) => t.localDate.slice(8) <= day.slice(8)), categories, day) : null), [day, categories, last.data, past]);

  const body = () => {
    if (!b || !now || !rows || !list || !day) return m.failed || !online ? <LoadFailed what="your analytics" error={m.error} onRetry={m.retry} /> : <LoadingRows what="your analytics" />;
    const money = (v: number) => formatMoneyShort(v, b.currency);
    const name = monthName(month), prevName = monthName(prev);
    const spent = b.spentBeforeToday + b.spentToday, n = Number(day.slice(8));
    const closed = b.timeline.filter((d) => (past ? true : d.date < day)), under = daysUnderBudget(closed);
    const active = b.timeline.filter((d) => (d.spent ?? 0) > 0).length, few = active < 3;
    const compared = Boolean(last.data?.some((t) => t.type === "expense" && t.reviewStatus === "approved"));
    const pending = !last.data && !last.isError && online, missing = !last.data && !pending;
    const beside = (compared || pending) && !few;
    const changes = compareSpending(rows, before ?? []);
    const was = (before ?? []).reduce((s, r) => s + r.amount, 0), is = rows.reduce((s, r) => s + r.amount, 0);
    const found = few || pending ? [] : insights({ month, open: !past, days: b.timeline, changes, compared, topShop: (id) => topShop(list, id), currency: b.currency });
    const settings = settingsOn(b.plan, day), budgeted = b.health !== "unconfigured";
    const top = rows[0];
    const tiles: [string, string, string, string?][] = past ? [
      [`Spent in ${name}`, money(spent), !compared ? "Pocket money" : is === was ? `The same as ${prevName}` : `${money(Math.abs(is - was))} ${is < was ? "less" : "more"} than ${prevName}`, compared && is < was ? "text-success" : undefined],
      ["Average per day", money(Math.round(spent / n)), `Over all ${n} days`],
      ["Days under budget", budgeted ? `${under} of ${closed.length}` : "None", budgeted ? "Within that day's allowance" : "No budget that month"],
      b.poolRemaining < 0 ? ["Over budget", money(-b.poolRemaining), "More than the pocket money", "text-danger"] : ["Left over", budgeted ? money(b.poolRemaining) : "None", budgeted ? "Pocket money not spent" : "No budget that month"],
    ] : [
      [`Spent in ${name}`, money(spent), `Pocket money · ${n} ${n === 1 ? "day" : "days"}`],
      ["Average per day", money(Math.round(spent / n)), `${money(spent)} ÷ ${n}`],
      ["Biggest category", top ? (wide ? `${top.name} · ${money(top.amount)}` : top.name) : "None yet", !top ? "Nothing spent" : top.limit ? `${wide ? "" : `${money(top.amount)} · `}${percentOf(top.amount, top.limit)}% of its ${money(top.limit)} limit` : `${wide ? "" : `${money(top.amount)} · `}${Math.round((top.amount / is) * 100)}% of your spending`],
      ["Savings rate", budgeted ? `${Math.round((b.savings / settings.monthlySalary) * 100)}%` : "None", budgeted ? `${money(b.savings)} of ${money(settings.monthlySalary)}, planned` : "No budget yet"],
    ];
    const hero = heroView(b, b.currency);
    const colors = new Map((categories ?? []).map((c) => [c.id, c.color]));
    const byCategory = (planets: boolean) => (
      <section className={card} aria-labelledby="by-category">
        <CardHead id="by-category" title="By category" note={past ? `All of ${name}` : "So far"} />
        {rows.length === 0 ? <p className="py-3 text-small text-text2">No pocket money spent in {name}{past ? "" : " yet"}.</p>
          : planets ? <div className="flex flex-col items-center"><MilkyWay below rows={rows} transactions={list} colors={colors} state={hero.state} fill={hero.fill} dayOfMonth={n} currency={b.currency} width={340} height={260} />
            <ul className="mt-3 flex flex-wrap justify-center gap-x-4 gap-y-1.5 text-caption text-text2">{rows.slice(0, 8).map((r) => <li key={r.id ?? "none"} className="flex items-center gap-1.5"><span className="bead size-2.5" style={{ "--c": categoryColor(r.color) } as CSSProperties} aria-hidden="true" />{r.name}</li>)}</ul></div>
          : <ul className="mt-2 grid grid-cols-[minmax(0,96px)_minmax(0,1fr)_auto] gap-3">{rows.slice(0, 8).map((r) => (
            <li key={r.id ?? "none"} className="col-span-full grid grid-cols-subgrid items-center text-[13px]">
              <span className="truncate font-medium" title={r.name}>{r.name}</span>
              <Bar width={r.amount / rows[0].amount} color={categoryColor(r.color)} />
              <span className="num amt text-right font-semibold">{money(r.amount)}</span>
            </li>
          ))}</ul>}
        {!planets && rows.length > 8 && <p className="mt-3 text-caption text-text2">And {rows.length - 8} smaller ones.</p>}
      </section>
    );
    const most = Math.max(1, ...changes.map((c) => Math.max(c.amount, c.before)));
    const span = past ? "whole months" : `same ${n} ${n === 1 ? "day" : "days"}`;
    return (
      <>
        {past && <p className="-my-1 text-small text-text2">Looking back at {name}. {day.slice(0, 4) !== now.today.slice(0, 4) && `${day.slice(0, 4)}. `}<button type="button" className="link" onClick={() => m.go(m.thisMonth)}>Back to {monthName(m.thisMonth)}</button></p>}
        <Timeline key={month} days={b.timeline} today={day} selected={picked?.slice(0, 7) === month && picked <= day ? picked : day} onSelect={setPicked} currency={b.currency} size={wide ? [1240, 190] : [326, 112]} />
        {!few && missing && <Note title={`Couldn't load ${prevName} to compare with`}>The rest of the page is right. <button type="button" className="link" onClick={() => void last.refetch()}>Try again</button></Note>}
        {!few && last.data && !compared && <Note title={`Nothing in ${prevName} to compare with`}>You see {name} on its own.{!past && ` In ${monthName(shiftMonth(month, 1))}, ${name} becomes the month to compare with.`}</Note>}
        {few && <Note title={active === 0 ? `Nothing spent in ${name}${past ? "" : " yet"}` : `${active === 1 ? "One day isn't" : "Two days aren't"} enough to spot patterns`}>{active === 0 ? "This page fills up as you log what you spend." : "This is only what happened. Comparisons and what stands out appear once three days have spending."}</Note>}
        <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-5">
          {tiles.map(([k, v, note, tone]) => (
            <div key={k} className="glass flex min-w-0 flex-col gap-1 p-4 lg:p-5">
              <dt className="text-[13px] text-text2">{k}</dt>
              <dd className="flex flex-col gap-1"><span className="amt wrap-anywhere font-display text-[20px] font-semibold tracking-tight lg:text-[26px]">{v}</span><span className={`amt text-caption ${tone ?? "text-text2"}`}>{note}</span></dd>
            </div>
          ))}
        </dl>
        <div className={`grid grid-cols-1 items-start gap-5 ${beside ? "lg:grid-cols-2 xl:grid-cols-3" : "lg:grid-cols-[1.3fr_1fr]"}`}>
          {byCategory(wide && !past && beside)}
          {pending && !few && <div className={card}><LoadingRows what={prevName} rows={4} /></div>}
          {compared && !few && (
            <section className={card} aria-labelledby="against" style={{ "--was": "color-mix(in srgb, var(--color-text2) 60%, transparent)" } as CSSProperties}>
              <CardHead id="against" title={`Against ${prevName}`} note={span} />
              <ul className="mt-2 flex flex-col gap-3">{changes.slice(0, 7).map((c) => (
                <li key={c.id ?? "none"} title={hidden ? undefined : `${money(c.amount)} against ${money(c.before)}`} className="grid grid-cols-[minmax(0,88px)_minmax(0,1fr)_52px] items-center gap-3 text-[13px]">
                  <span className="truncate font-medium">{c.name}</span>
                  <span className="flex flex-col gap-0.5"><Bar thin width={c.amount / most} color={categoryColor(c.color)} /><Bar thin width={c.before / most} color="var(--was)" /><span className="sr-only">{money(c.amount)} against {money(c.before)}</span></span>
                  <span className={`num text-right font-semibold ${c.percent === null || c.percent === 0 ? "text-text2" : c.percent > 0 ? "text-warning" : "text-success"}`}>{c.percent === null ? "New" : `${c.percent > 0 ? "+" : c.percent < 0 ? "−" : ""}${Math.abs(c.percent)}%`}</span>
                </li>
              ))}</ul>
              {changes.length > 7 && <p className="mt-3 text-caption text-text2">And {changes.length - 7} smaller {changes.length === 8 ? "one" : "ones"}, counted in the total.</p>}
              <p className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-caption text-text2">
                <span>Upper bar {name}</span><span className="flex items-center gap-1.5"><i className="h-1.5 w-4 rounded-full bg-(--was)" aria-hidden="true" />{prevName}</span>
              </p>
              <p className="amt mt-1 text-caption text-text2">In all {money(is)} against {money(was)}{was > 0 && (Math.round(((is - was) / was) * 100) === 0 ? ", about the same" : `, ${is > was ? "+" : "−"}${Math.abs(Math.round(((is - was) / was) * 100))}%`)}.</p>
            </section>
          )}
          {found.length > 0 && (
            <section aria-label="What stands out" className={`flex flex-col gap-3 ${compared ? "lg:col-span-2 lg:grid lg:grid-cols-3 xl:col-span-1 xl:flex" : ""}`}>
              {found.map((i) => {
                const [icon, tone] = TONE[i.tone];
                return (
                  <article key={i.title} className="glass flex flex-col gap-2 p-4">
                    <span className="grid size-9 place-items-center rounded-xl" style={{ color: tone, background: `color-mix(in srgb, ${tone} 15%, transparent)` }}><Icon name={icon} size={18} /></span>
                    <h2 className="wrap-anywhere text-small font-semibold">{i.title}</h2>
                    <p className="amt wrap-anywhere text-caption text-text2">{i.detail}</p>
                  </article>
                );
              })}
            </section>
          )}
        </div>
        {!past && budgeted && settings.salaryDay && n < 3 && <p className="text-caption text-text2">Months run from the 1st, whichever day your salary comes. Yours comes on the {nth(settings.salaryDay)}.</p>}
      </>
    );
  };

  return (
    <Shell kicker={wide ? "Money" : undefined} title={wide ? "Analytics" : "Money"} onAdd={() => setAdding(true)}>
      <DemoBanner />
      {now && <MonthNav month={month} thisMonth={m.thisMonth} onGo={m.go} />}
      {body()}
      {adding && now && <TransactionPanel currency={now.currency} timeZone={now.timezone} onClose={() => setAdding(false)} />}
    </Shell>
  );
}

const CardHead = ({ id, title, note }: { id: string; title: string; note: string }) => <div className="flex min-h-8 flex-wrap items-center justify-between gap-x-3"><h2 id={id} className="font-semibold">{title}</h2><span className="text-caption text-text2">{note}</span></div>;
const Bar = ({ width, color, thin }: { width: number; color: string; thin?: boolean }) => <span className={`overflow-hidden rounded-r-[4px] ${thin ? "h-1.5" : "h-2 bg-(--track)"}`} aria-hidden="true"><span className="block h-full rounded-r-[4px]" style={{ width: `${width * 100}%`, background: color }} /></span>;
const Note = ({ title, children }: { title: string; children: ReactNode }) => <div role="note" className="glass flex flex-col gap-1 border-dashed! p-4"><b className="text-small font-semibold">{title}</b><p className="text-small text-text2">{children}</p></div>;
