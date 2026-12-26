import { useBudget, useSaveBudget } from "@financetask/api";
import { budgetOn, errorText, formatMoneyShort, monthName, nth, planAfter, shortDate, type BudgetSettings } from "@financetask/core";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { amountOf, parseBudget, type CostKind, type Form, type Line } from "../lib/budgetForm";
import { storedUser } from "../lib/lastCopy";
import { clearSetup, readSetup, STEP_NAMES, writeSetup, type SetupDraft } from "../lib/setupDraft";
import { useTitle } from "../lib/useTitle";
import { useOnline } from "../lib/useOnline";
import { useWide } from "../lib/useWide";
import { Brand } from "../ui/Brand";
import { symbolOf } from "../ui/entry";
import { Icon } from "../ui/Icon";
import { Orb } from "../ui/Orb";
import { Aurora } from "../ui/Shell";
import { LoadFailed, LoadingRows } from "../ui/States";

const line = (name: string, i: number, kind: CostKind): Line => ({ key: `${kind}-${i}`, name, amount: "" });
const START: SetupDraft = { step: 0, spent: "", form: { salary: "", payday: 1, fixed: ["Rent", "Maid", "Insurance"].map((n, i) => line(n, i, "fixed")), variable: ["Electricity", "Internet"].map((n, i) => line(n, i, "variable")), mode: "percent", savings: "20", emergency: "" } };
const TEXT: [title: string, text: string][] = [
  ["Your salary fills the glass", "What reaches your account each month, after tax."],
  ["Fixed costs drain out first", "Rent, help, insurance, EMIs: what you pay no matter what."],
  ["Then the bills that change", "Your best guess for a month. Leave out what you don't have."],
  ["Set some aside, keep the rest", "Savings are held back from your daily money. The emergency fund is a separate amount you already have."],
  ["How much have you already spent this month?", "Only pocket money: not rent, and not bills. Then today's number is honest from day one."],
];

/** A row without an amount is a suggestion nobody used. */
const used = (ls: Line[]) => ls.filter((l) => l.amount.trim() !== "");
const settingsOf = (f: Form): BudgetSettings => parseBudget({ ...f, fixed: used(f.fixed), variable: used(f.variable) });
const tryOr = <T,>(read: () => T, other: T): T => { try { return read(); } catch { return other; } };
const total = (ls: Line[]) => used(ls).reduce((t, l) => t + tryOr(() => amountOf(l.amount, ""), 0), 0);

/** The first budget, one question at a time. The answers stay in this browser until it is finished. */
export function Setup() {
  const budget = useBudget(), save = useSaveBudget();
  const navigate = useNavigate(), location = useLocation();
  // Each step has its own place in the history, so Back goes one step back.
  const place = location.state as { step?: number; from?: boolean } | null;
  useTitle("Your budget");
  const wide = useWide(), online = useOnline();
  const [draft, setDraft] = useState<SetupDraft>(() => readSetup(storedUser()) ?? START);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const title = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);
  const b = budget.data;
  const steps = b?.today.endsWith("-01") ? 4 : 5; // on the 1st nothing can have been spent before
  const step = Math.min(place?.step ?? draft.step, steps - 1);
  useEffect(() => { if (moved.current) title.current?.focus(); }, [step]);

  if (!b) return <main className="mx-auto max-w-[760px] p-6"><Aurora />{budget.isError || !online ? <LoadFailed what="your budget" error={budget.error} onRetry={() => void budget.refetch()} /> : <LoadingRows what="your budget" />}</main>;
  if (b.health !== "unconfigured" && !saving) return <Navigate to="/settings/budget" replace />;

  const { form, spent } = draft;
  const put = (d: Partial<SetupDraft>) => { const next = { ...draft, step, ...d }; setDraft(next); setError(null); writeSetup(storedUser(), next); };
  const change = (c: Partial<Form>) => put({ form: { ...form, ...c } });
  const go = (n: number) => {
    moved.current = true;
    put({ step: n });
    if (n === step - 1 && place?.from) return void navigate(-1);
    void navigate("/setup", { replace: true, state: { ...place, step: n > step ? step : n } });
    if (n > step) void navigate("/setup", { state: { step: n, from: true } });
  };
  const money = (m: number) => formatMoneyShort(m, b.currency), sign = symbolOf(b.currency);

  const salary = tryOr(() => amountOf(form.salary, ""), 0), fixed = total(form.fixed), variable = total(form.variable);
  const savings = Math.round((salary * Number(form.savings)) / 100);
  const parts = [salary, fixed, variable, savings];
  const before = parts.slice(1, step).reduce((l, p) => l - p, salary), left = step === 0 ? salary : step === 4 ? before : before - parts[step];
  const gone = step === 4 ? tryOr(() => amountOf(spent, ""), 0) : 0;
  const known = b.spends.filter((s) => s.localDate <= b.today);
  const start = tryOr(() => { const s = settingsOf(form); return budgetOn(planAfter(b.plan, s, b.today, gone).plan, known, b.today); }, null);
  const logged = known.reduce((t, s) => t + (s.countsAgainstPocket && s.localDate < b.today ? s.amount : 0), 0);
  const month = monthName(b.today.slice(0, 7));

  const next = async (e: FormEvent) => {
    e.preventDefault();
    if (saving) return;
    let settings: BudgetSettings, alreadySpent: number;
    try {
      // Later answers can't be wrong yet: they have a start value.
      settings = settingsOf(step < 1 ? { ...form, fixed: [], variable: [] } : form);
      if (settings.monthlySalary === 0) { if (step > 0) go(0); return setError("Salary: enter an amount above 0."); }
      // Payments are found by the cost's name, so two costs can't share one.
      const names = [...(step > 0 ? settings.fixed : []), ...(step > 1 ? settings.variable : [])].map((l) => l.name), twice = names.find((n, i) => names.findIndex((o) => o.toLowerCase() === n.toLowerCase()) !== i);
      if (twice) return setError(`You have two costs called “${twice}”. Rename or remove one.`);
      alreadySpent = step === 4 ? amountOf(spent, "Already spent") : 0;
    } catch (err) { return setError(errorText(err, "Check the amounts.")); }
    if (step < steps - 1) return go(step + 1);
    setSaving(true);
    setError(null);
    try {
      await save.mutateAsync({ ...settings, alreadySpent });
      clearSetup();
      navigate("/", { replace: true });
    } catch (err) { setSaving(false); setError(`Couldn't save your budget. ${errorText(err, "Try again.")} Your answers are still here.`); }
  };

  const costs = (kind: CostKind) => <Costs kind={kind} lines={form[kind]} sign={sign} onChange={(ls) => change({ [kind]: ls })} />;
  const how = step === 0 ? "Start" : step === 4 ? `${money(before)} for ${month}` : `${money(before)} − ${money(parts[step])}${step === 3 ? " savings" : ""}`;
  const [heading, text] = TEXT[step];
  const later = <Link to="/" className="btn btn-text">Finish later</Link>;
  return (
    <>
      <Aurora />
      <div className="mx-auto flex min-h-dvh max-w-[1208px] flex-col gap-5 px-4 py-5 lg:gap-8 lg:px-8 lg:py-7">
        <header className="grid min-h-11 grid-cols-[1fr_auto_1fr] items-center gap-3">
          {step > 0 ? <button type="button" className="round glass" disabled={saving} aria-label={`Back to ${STEP_NAMES[step - 1]}`} onClick={() => go(step - 1)}><Icon name="back" /></button> : <Brand />}
          <span className="flex gap-1.5" aria-hidden="true">{Array.from({ length: steps }, (_, i) => <i key={i} className={`h-1.5 rounded-full ${i === step ? "w-6 bg-primary" : i < step ? "w-2 bg-primary" : "w-2 bg-(--track)"}`} />)}</span>
          <span className="justify-self-end">{later}</span>
        </header>
        <main className="grid grid-cols-1 items-center gap-5 lg:flex-1 lg:grid-cols-[minmax(0,1fr)_460px] lg:gap-14">
          <div className="flex flex-col items-center gap-2 text-center lg:items-start lg:gap-3 lg:text-left">
            <Orb state="normal" fill={salary > 0 ? Math.max(0, Math.min(1, (left - gone) / salary)) : 0} size={wide ? 200 : 150} />
            <p className="font-mono text-[11px] font-semibold uppercase tracking-[.06em] text-text2">Step {step + 1} of {steps} · {STEP_NAMES[step]}</p>
            <h1 ref={title} tabIndex={-1} className="font-display text-h2 font-semibold tracking-tight outline-none lg:text-[40px] lg:font-bold lg:leading-[1.1]">{heading}</h1>
            <p className="max-w-[440px] text-small text-text2 lg:text-body">{step === 4 ? `It's ${shortDate(b.today)}. A rough number is fine. ${text}` : text}</p>
          </div>
          <form onSubmit={(e) => void next(e)} noValidate className="flex min-w-0 flex-col gap-3.5">
            <fieldset disabled={saving} className="glass flex min-w-0 flex-col gap-3 p-4 lg:p-5">
              <legend className="sr-only">{STEP_NAMES[step]}</legend>
              {step === 0 && <><Amount label="Salary each month" sign={sign} value={form.salary} onChange={(salary) => change({ salary })} />
                <label className="label">Arrives on<select className="field" value={form.payday ?? 1} onChange={(e) => change({ payday: Number(e.target.value) })}>{Array.from({ length: 31 }, (_, i) => <option key={i} value={i + 1}>{nth(i + 1)} of the month</option>)}</select></label></>}
              {step === 1 && costs("fixed")}
              {step === 2 && costs("variable")}
              {step === 3 && <>
                <label className="label"><span className="flex justify-between gap-3"><span>Savings, <span className="num">{form.savings}%</span> of salary</span><b className="num amt text-text">{money(savings)}</b></span>
                  <input type="range" min={0} max={100} step={1} className="h-11 w-full accent-(--color-primary)" value={form.savings} aria-valuetext={`${form.savings}%, ${money(savings)}`} onChange={(e) => change({ savings: e.target.value })} /></label>
                <Amount label="Emergency fund, if you have one" sign={sign} value={form.emergency} onChange={(emergency) => change({ emergency })} />
                <p className="text-caption text-text2">Shown apart from your pocket money. It isn't taken from your salary.</p></>}
              {step === 4 && <><Amount label={`Spent since 1 ${month}`} sign={sign} value={spent} onChange={(v) => put({ spent: v })} />
                {logged > 0 && <p className="text-caption text-text2">Leave out the <span className="amt">{money(logged)}</span> you already added here.</p>}
                <p className="text-caption text-text2">Leave it empty if you spent nothing. The daily number may then look higher than it really is.</p></>}
            </fieldset>
            <div className="glass-raised flex flex-col gap-1 p-4 lg:p-5" aria-live="polite">
              <p className="flex justify-between gap-3 text-caption text-text2"><span className="amt">{how}{gone > 0 && ` − ${money(gone)} spent`}</span><span>updates as you type</span></p>
              <p className="flex items-baseline justify-between gap-3"><span className="text-[13px] font-semibold">{left < 0 ? "More than your salary by" : step === 3 ? `Pocket money for ${month}` : step === 4 ? "Left for the month" : "Left in the glass"}</span><b className={`num amt whitespace-nowrap font-display text-[clamp(18px,6.4vw,28px)] font-semibold tracking-tight ${left - gone < 0 ? "text-danger" : ""}`}>{money(left < 0 ? -left : left - gone)}</b></p>
              {step > 2 && left >= 0 && start && <p className="text-caption text-text2">{start.poolRemaining > 0 ? <>That is <b className="amt text-text">{money(start.dailyAllowance)}</b> for today, with {start.daysRemaining} {start.daysRemaining === 1 ? "day" : "days"} to go.{step === 3 && steps === 5 && " Next we take off what you already spent."}</> : `Nothing is left for the rest of ${month}. You can still go on: it starts afresh on the 1st.`}</p>}
              {left < 0 && <p className="text-caption text-text2">You can go on, but there would be no pocket money.</p>}
            </div>
            {error && <p role="alert" className="text-[13px] text-danger">{error}</p>}
            <button type="submit" className="btn" disabled={saving}>{saving ? "Saving…" : step === steps - 1 ? "Finish · see today" : `Next · ${STEP_NAMES[step + 1]}`}</button>
          </form>
        </main>
      </div>
    </>
  );
}

function Amount({ label, hidden, sign, value, onChange }: { label: string; /** Only for screen readers. */ hidden?: boolean; sign: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="label"><span className={hidden ? "sr-only" : ""}>{label}</span>
      <span className="field flex items-center gap-1 max-sm:px-2.5!"><span aria-hidden="true">{sign}</span><input aria-label={label} className="num amt w-full min-w-0 bg-transparent text-right font-semibold outline-none" inputMode="decimal" autoComplete="off" placeholder="0" value={value} onChange={(e) => onChange(e.target.value)} /></span>
    </label>
  );
}

function Costs({ kind, lines, sign, onChange }: { kind: CostKind; lines: Line[]; sign: string; onChange: (ls: Line[]) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const set = (key: string, c: Partial<Line>) => onChange(lines.map((l) => (l.key === key ? { ...l, ...c } : l)));
  const add = () => { onChange([...lines, line("", Date.now(), kind)]); setTimeout(() => [...(box.current?.querySelectorAll<HTMLInputElement>("[data-name]") ?? [])].at(-1)?.focus()); };
  return (
    <div ref={box} className="flex flex-col gap-3">
      {lines.map((l, i) => {
        const name = l.name.trim() || `Cost ${i + 1}`;
        return (
          <div key={l.key} role="group" aria-label={name} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)_36px] items-center gap-1.5 sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_44px] sm:gap-2">
            <input data-name className="field" aria-label={`Name of cost ${i + 1}`} placeholder="Name" maxLength={60} value={l.name} onChange={(e) => set(l.key, { name: e.target.value })} />
            <Amount hidden label={`${name}, each month`} sign={sign} value={l.amount} onChange={(amount) => set(l.key, { amount })} />
            <button type="button" className="round max-sm:w-9!" aria-label={`Remove ${name}`} onClick={() => { onChange(lines.filter((x) => x.key !== l.key)); box.current?.querySelector<HTMLElement>("[data-add]")?.focus(); }}><Icon name="close" size={18} /></button>
          </div>
        );
      })}
      <button data-add type="button" className="btn btn-text self-start px-0!" onClick={add}>+ Add another</button>
      <p className="text-caption text-text2">{kind === "fixed" ? "Rows without an amount are left out. Due days and yearly costs can be added later in Settings." : "Rows without an amount are left out."}</p>
    </div>
  );
}
