import { kindOn, toSpendEntry, useCategories, useTransactions, type BudgetData } from "@financetask/api";
import { budgetOn, formatMoney, heroView, leftToday, shortDate, weekdayDate, type LocalDate, type TimelineDay } from "@financetask/core";
import { categoryColor } from "../../lib/format";
import { useWide } from "../../lib/useWide";
import { Icon } from "../../ui/Icon";
import { Orb } from "../../ui/Orb";
import { Rolling } from "../../ui/Rolling";

/** Says the numbers aren't today's: a ribbon under the header on desktop, a bar above the dock on phones. */
export function PastRibbon({ b, day, onBack }: { b: BudgetData; day: LocalDate; onBack: () => void }) {
  if (!useWide()) {
    return (
      <div role="note" className="past-pulse fixed inset-x-3 bottom-[100px] z-10 flex items-center gap-2.5 rounded-[22px] border border-(--past) bg-(--past-bg) py-2 pl-4 pr-2 backdrop-blur-xl lg:hidden">
        <span className="flex-1 text-[13px]"><b>Viewing {shortDate(day)}</b>, not today</span>
        <button type="button" className="btn min-h-11! px-3.5!" onClick={onBack}>Back to today</button>
      </div>
    );
  }
  return (
    <div role="note" className="past-pulse flex items-center gap-3.5 rounded-[20px] border border-(--past) bg-(--past-bg) py-3 pl-[18px] pr-3">
      <span className="text-(--past)"><Icon name="history" /></span>
      <span className="flex-1 text-[13px]"><b>Looking back at {weekdayDate(day)}.</b> Numbers below are for that day, not today.</span>
      <button type="button" className="btn min-h-11!" onClick={onBack}>
        <Icon name="undo" />
        <span>Back to today · <span className="num amt">{formatMoney(Math.abs(leftToday(b)), b.currency)}</span> {leftToday(b) < 0 ? "over" : "left"}</span>
        <kbd className="kbd h-[22px]! border-current! px-1.5! text-[11px]! text-inherit!" aria-hidden="true">T</kbd>
      </button>
    </div>
  );
}

export function PastHero({ b, day }: { b: BudgetData; day: TimelineDay }) {
  const wide = useWide();
  const hero = heroView(budgetOn(b.plan, b.spends, day.date), b.currency);
  // Once the month's money is gone nothing says "over": Home shows what came from the emergency fund.
  const gone = hero.state === "exhausted";
  const money = (m: number) => <span className="num amt">{formatMoney(m, b.currency)}</span>;
  const spent = day.spent ?? 0;
  const spare = day.allowance - spent;
  return (
    <section aria-label={weekdayDate(day.date)} className="glass-raised relative col-span-2 flex flex-col items-center gap-1.5 overflow-x-clip p-5 text-center lg:col-span-1 lg:gap-2 lg:p-7">
      <span className="tag absolute left-3.5 top-3.5 min-h-7! border border-(--past) px-3! lg:left-[18px] lg:top-[18px]" style={{ "--tone": "var(--past)" } as React.CSSProperties}>{weekdayDate(day.date)} · closed</span>
      {/* The text below says it all; the orb's own label is written for today. */}
      <div className="mt-[18px] opacity-85 grayscale-[.55] lg:mt-6 xl:mt-0" aria-hidden="true"><Orb state={hero.state} fill={hero.fill} size={wide ? 200 : 150} /></div>
      <p className="mt-1.5 text-[13px] text-text2">Spent on {weekdayDate(day.date)}</p>
      <p className="num amt text-[44px] leading-tight tracking-tight text-text2 lg:text-[52px]" style={{ fontWeight: 400 }} aria-live="polite">
        <Rolling text={formatMoney(spent, b.currency)} testId="hero-remaining" />
      </p>
      {day.noBudget ? <p className="text-[13px] text-text2">Your budget hadn't started yet</p> : gone && day.allowance === 0 ? <p className="text-[13px] text-text2">The month's pocket money was already used up</p> : <p className="text-[13px] text-text2">of {money(day.allowance)} that day · {gone ? "the month's money ran out" : spare < 0 ? <>over by {money(-spare)}</> : spare === 0 ? "right on it ✓" : <>under by {money(spare)} ✓</>}</p>}
      {wide && <p className="max-w-[300px] text-caption text-text2">Past days use a lighter number and a date tag. Only today gets the bold number and the word “left”.</p>}
    </section>
  );
}

/** Under the timeline: the day's figures, then what it went on. */
export function PastDetails({ b, day }: { b: BudgetData; day: TimelineDay }) {
  const transactions = useTransactions(day.date.slice(0, 7));
  const categories = useCategories();
  const spent = day.spent ?? 0;
  const gone = !day.noBudget && budgetOn(b.plan, b.spends, day.date).poolRemaining <= 0;
  const kinds = new Map(categories.data?.map((c) => [c.id, { kind: kindOn(c, day.date) }]));
  const rows = transactions.data?.filter((t) => t.localDate === day.date && t.type === "expense");
  const note = (transactions.isError && !rows) || (categories.isError && !categories.data) ? "Couldn't load that day's spending." : !rows || !categories.data ? "Loading…" : rows.length === 0 ? "Nothing spent that day." : null;
  return (
    <>
      <dl className="grid grid-cols-3 gap-3 max-lg:hidden">
        {[
          ["That day's allowance", day.noBudget ? "—" : formatMoney(day.allowance, b.currency), "amt"],
          ["Spent", formatMoney(spent, b.currency), "amt"],
          ["Closed", day.noBudget ? "No budget yet" : gone ? "Money used up" : spent > day.allowance ? "Over" : "Under · bloomed", ""],
        ].map(([k, v, amt]) => (
          <div key={k} className="flex min-w-0 flex-col gap-0.5 rounded-2xl border border-border p-3">
            <dt className="text-caption text-text2">{k}</dt><dd className={`num text-[18px] font-bold ${amt}`}>{v}</dd>
          </div>
        ))}
      </dl>
      <div>
        <h3 id="past-spending" className="pb-1.5 text-[13px] font-bold">That day's spending</h3>
        {note ? <p className="border-t border-border py-3.5 text-[13px] text-text2">{note}</p> : (
          <ul aria-labelledby="past-spending">
            {rows!.map((t) => (
              <li key={t.id} className="flex min-h-12 items-center gap-3 border-t border-border text-[13px]">
                <span className="bead size-[22px]" style={{ "--c": categoryColor(categories.data!.find((c) => c.id === t.categoryId)?.color ?? null) } as React.CSSProperties} aria-hidden="true" />
                <span className="min-w-0 flex-1 truncate">{t.title}</span>
                {/* Rows the "Spent" figure leaves out say why. */}
                {t.reviewStatus !== "approved" ? <span className="tag" style={{ "--tone": "var(--color-warning)" } as React.CSSProperties}>To review</span>
                  : !toSpendEntry(t, kinds).countsAgainstPocket && <span className="tag">Not pocket money</span>}
                <span className="num amt whitespace-nowrap">−{formatMoney(t.amount, b.currency)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}
