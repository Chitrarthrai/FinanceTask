import type { CategorySpend } from "@financetask/api";
import { useEffect } from "react";
import { Link, useLocation } from "react-router-dom";
import { useWide } from "../lib/useWide";
import { EntryFrame } from "../ui/EntryFrame";
import { MilkyWay } from "../ui/MilkyWay";

const SPENT: [string, number, number][] = [["Food", 591000, 1], ["Fun", 495000, 3], ["Groceries", 388000, 6], ["Shopping", 344000, 5], ["Transport", 298000, 4], ["Bills", 214800, 2], ["Health", 185000, 7]];
const ROWS: CategorySpend[] = SPENT.map(([name, amount, c]) => ({ id: name, name, amount, color: `var(--color-category-${c})`, limit: null }));
const COLORS = new Map(ROWS.map((r) => [r.id!, r.color]));
const SUM = [["Start with", "Salary", "₹85,000"], ["−", "Fixed costs", "₹28,500"], ["−", "Changing bills", "₹3,200"], ["−", "Savings, 20%", "₹17,000"], ["=", "Pocket money", "₹36,300"]];
const ALSO = [["Tasks beside your money", "A board, a list and a calendar. Bills and to-dos in one place."], ["See where it went", "Categories with limits, this month against the last, and a report to save as PDF."], ["Paste a bank SMS", "It is read on your device. You check the entry before it counts."]];

/** The start page: what the app does, with example figures, and the way in. */
export function Landing() {
  const wide = useWide();
  const { hash } = useLocation();
  useEffect(() => { if (hash === "#how") document.getElementById("how")?.scrollIntoView(); }, [hash]);
  return (
    <EntryFrame action={<><a href="#how" className="btn btn-text hidden! sm:inline-flex!">How it works</a><Link to="/login" className="btn btn-outline min-h-11!">Sign in</Link></>}>
      <main className="flex flex-col gap-14 lg:gap-16">
        <section className="grid grid-cols-1 items-center gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <div className="flex min-w-0 flex-col items-start gap-5">
            <p className="font-mono text-[11px] font-semibold uppercase tracking-[.06em] text-primary">Money and tasks in one place</p>
            <h1 className="font-display text-[40px] font-bold leading-[1.05] tracking-tight sm:text-[52px] xl:text-[64px]">Know exactly what you can spend today.</h1>
            <p className="max-w-[540px] leading-relaxed text-text2 lg:text-[18px]">Salary in, bills and savings out, and what's left becomes one daily number in a glass. Overspend today and tomorrow adjusts by itself.</p>
            <div className="flex flex-wrap gap-3"><Link to="/login?demo=1" className="btn">Try the demo</Link><Link to="/login?signup=1" className="btn btn-outline">Create free account</Link></div>
            <p className="text-caption text-text2">No sign-up for the demo. Its sample data resets every night.</p>
          </div>
          <figure className="flex min-w-0 justify-self-stretch flex-col items-center gap-1.5 text-center">
            <MilkyWay rows={ROWS} transactions={[]} colors={COLORS} state="normal" fill={0.5} dayOfMonth={21} currency="INR" width={wide ? 440 : 270} height={wide ? 300 : 220} />
            <figcaption className="flex flex-col gap-1.5"><span className="text-text2">Left to spend today</span><b className="font-display text-[44px] font-bold leading-none tracking-tight lg:text-[56px]">₹416.36</b><span className="text-caption text-text2">An example. Your money is in the glass, your categories are in orbit.</span></figcaption>
          </figure>
        </section>
        <section id="how" aria-labelledby="how-title" className="flex scroll-mt-6 flex-col gap-4">
          <h2 id="how-title" className="font-display text-h2 font-semibold">How the budget works</h2>
          <ol className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            {SUM.map(([sign, name, amount], i) => <li key={name} className={`${i === 4 ? "glass-raised max-lg:col-span-2" : "glass"} flex min-w-0 flex-col gap-1 p-4`}><span className="text-caption text-text2">{sign}</span><span className="text-[13px] font-medium">{name}</span><b className="font-display text-h3 font-semibold">{amount}</b></li>)}
          </ol>
          <p className="max-w-[720px] text-small text-text2">Pocket money that is left, divided by the days that are left, is today's allowance. Say ₹9,200 is left on 21 December, with 11 days to go: ₹9,200 ÷ 11 = <b className="text-text">₹836.36</b> for today.</p>
        </section>
        <section aria-labelledby="also" className="flex flex-col gap-4">
          <h2 id="also" className="font-display text-h2 font-semibold">Also inside</h2>
          <ul className="grid gap-3 sm:grid-cols-3">{ALSO.map(([t, d]) => <li key={t} className="glass flex flex-col gap-1.5 p-5"><b className="font-semibold">{t}</b><span className="text-[13px] text-text2">{d}</span></li>)}</ul>
        </section>
      </main>
    </EntryFrame>
  );
}
