import { Link } from "react-router-dom";
import { storedUser } from "../../lib/lastCopy";
import { readSetup, STEP_NAMES } from "../../lib/setupDraft";
import { useWide } from "../../lib/useWide";
import { Icon } from "../../ui/Icon";
import { Orb } from "../../ui/Orb";

const STEPS = ["Your salary and the day it arrives", "Fixed costs like rent and maid", "Bills that change, like electricity", "Savings and an emergency fund"];
const GHOSTS = Array.from({ length: 31 }, (_, i) => 30 + ((i * 37) % 70));

/** Home before there is a budget: what to do first, and no made-up numbers. */
export function NewUser({ name, onAdd }: { name?: string; onAdd: () => void }) {
  const begun = readSetup(storedUser());
  const start = <Link to="/setup" className="btn self-stretch xl:self-auto">{begun ? `Continue · ${STEP_NAMES[begun.step]}` : "Set up my budget · about 3 min"}</Link>;
  const kept = begun && <p className="text-caption text-text2">Your answers so far are kept in this browser.</p>;
  if (!useWide()) {
    return (
      <>
        <section aria-labelledby="new-title" className="glass-raised flex flex-col items-center gap-3 px-5 py-6 text-center">
          <Orb state="setup" fill={0} size={180} />
          <h2 id="new-title" className="font-display text-[24px] font-semibold tracking-tight">What can you spend today?</h2>
          <p className="text-[13px] text-text2">We'll know after four quick answers: salary, fixed costs, changing bills and savings. Until then, no made-up numbers.</p>
          {start}{kept}
          <Link to="/transactions" className="btn btn-text">Look around first</Link>
        </section>
        <section className="glass flex flex-col p-4">
          <h2 className="font-semibold">Meanwhile</h2>
          <button type="button" onClick={onAdd} className="flex min-h-14 cursor-pointer items-center gap-3 text-left text-[13px]"><Icon name="plus" /><span>Add an expense. It counts once the budget starts.</span></button>
        </section>
      </>
    );
  }
  return (
    <div className="grid grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] gap-5">
      <section aria-labelledby="new-title" className="glass-raised flex flex-col items-center gap-[18px] overflow-x-clip p-8 xl:flex-row">
        <Orb state="setup" fill={0} size={220} />
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          <p className="text-[11px] font-semibold uppercase tracking-[.06em] text-text2" style={{ fontFamily: '"JetBrains Mono Variable", ui-monospace, monospace' }}>{name ? `Welcome, ${name}` : "Welcome"}</p>
          <h2 id="new-title" className="font-display text-[30px] font-semibold leading-[1.15] tracking-tight">Let's find what you can spend each day</h2>
          <p className="text-[13px] text-text2">Tell us your salary and what's already spoken for: rent, bills, savings. We pour out the rest into one honest number for each day. Until then, we won't guess.</p>
          <ol aria-label="Budget setup" className="flex flex-col gap-2 text-[13px]">
            {STEPS.map((s, i) => (
              <li key={s} className="flex items-center gap-2.5"><span className="num grid size-[26px] flex-none place-items-center rounded-full border border-borderStrong text-caption" aria-hidden="true">{i + 1}</span>{s}</li>
            ))}
          </ol>
          <div className="mt-1 flex flex-wrap items-center gap-2.5">
            {start}
            <Link to="/transactions" className="btn btn-text">Look around first</Link>
          </div>
          {kept}
        </div>
      </section>
      <section aria-labelledby="ghost-title" className="glass flex flex-col gap-3 p-[22px]">
        <div className="flex min-h-8 items-center justify-between gap-3"><h2 id="ghost-title" className="font-semibold">Your month</h2><span className="text-caption text-text2">Appears after setup</span></div>
        <div aria-hidden="true" className="flex h-[150px] items-end gap-[5px] border-b border-dashed border-borderStrong px-1">
          {GHOSTS.map((h, i) => <span key={i} className="flex-1 rounded-[3px] border border-b-0 border-dashed border-borderStrong" style={{ height: h }} />)}
        </div>
        <p className="text-[13px] text-text2">Each bar will be a day. The dashed line will be your daily allowance. No numbers until they're yours.</p>
        <div className="flex flex-col items-start gap-2 border-t border-border pt-1.5">
          <h3 className="text-[13px] font-bold">You can already</h3>
          <button type="button" className="chip" onClick={onAdd}>Add an expense</button>
          <p className="text-caption text-text2">Expenses you add now count once the budget starts.</p>
        </div>
      </section>
    </div>
  );
}
