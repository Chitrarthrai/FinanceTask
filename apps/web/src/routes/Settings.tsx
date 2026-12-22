import { useState, type FormEvent } from "react";
import { signOut, useApiClient, useBudget, useProfile, useSaveBudget, type BudgetData } from "@financetask/api";
import { computeBudget, formatMoneyShort, fromMinor, toMinor, type BudgetSettings } from "@financetask/core";
import { errorText } from "../lib/format";
import { ACCENTS, THEMES, usePrefs } from "../lib/prefs";
import { Icon } from "../ui/Icon";
import { Shell } from "../ui/Shell";
import { TransactionPanel } from "../ui/TransactionPanel";

interface Line { key: number; name: string; amount: string }
interface Form { salary: string; fixed: Line[]; variable: Line[]; mode: "percent" | "amount"; savings: string; emergency: string }

let nextKey = 0;
const rupees = (m: number) => (m === 0 ? "" : String(fromMinor(m)));
const toForm = (s: BudgetSettings): Form => ({
  salary: rupees(s.monthlySalary),
  fixed: s.fixed.map((l) => ({ key: nextKey++, name: l.name, amount: rupees(l.amount) })),
  variable: s.variable.map((l) => ({ key: nextKey++, name: l.name, amount: rupees(l.amount) })),
  mode: s.savings.mode,
  savings: s.savings.mode === "percent" ? String(s.savings.value) : rupees(s.savings.value),
  emergency: rupees(s.emergencyFund),
});

/** Empty means 0; throws with the field's name when it isn't an amount. */
function amount(text: string, field: string): number {
  const plain = text.replace(/[,\s]/g, "");
  if (plain === "") return 0;
  if (!/^\d{1,10}(\.\d{1,2})?$/.test(plain)) throw new Error(`${field}: enter an amount such as 1,250 or 1250.50`);
  return toMinor(plain);
}

export function parseBudget(f: Form): BudgetSettings {
  const lines = (ls: Line[]) =>
    ls.filter((l) => l.name.trim() || l.amount.trim()).map((l) => {
      if (!l.name.trim()) throw new Error("Give every cost a name");
      return { name: l.name.trim(), amount: amount(l.amount, l.name.trim()) };
    });
  let savings: BudgetSettings["savings"];
  if (f.mode === "percent") {
    const value = f.savings.trim() === "" ? 0 : Number(f.savings);
    if (!(value >= 0 && value <= 100)) throw new Error("Savings: enter a percentage from 0 to 100");
    savings = { mode: "percent", value };
  } else savings = { mode: "amount", value: amount(f.savings, "Savings") };
  return {
    monthlySalary: amount(f.salary, "Monthly salary"),
    fixed: lines(f.fixed),
    variable: lines(f.variable),
    savings,
    emergencyFund: amount(f.emergency, "Emergency fund"),
  };
}

export function Settings() {
  const client = useApiClient();
  const budget = useBudget();
  const profile = useProfile();
  const [prefs, setPrefs] = usePrefs();
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const b = budget.data;

  return (
    <Shell title="Settings" onAdd={() => setAdding(true)}>
      <div className="grid items-start gap-5 lg:grid-cols-[1.4fr_1fr]">
        {b ? <BudgetForm b={b} /> : (
          <div className="glass p-6" role={budget.isError ? "alert" : "status"}>
            {budget.isError ? <><p>Couldn't load your budget. {budget.error.message}</p><button type="button" className="btn btn-outline mt-3" onClick={() => void budget.refetch()}>Try again</button></> : "Loading your budget…"}
          </div>
        )}
        <div className="flex flex-col gap-5">
          <section className="glass flex flex-col gap-4 p-6">
            <h2 className="font-semibold">Look</h2>
            <Choice name="theme" legend="Theme" options={THEMES} labels={{ system: "System", light: "Light", dark: "Dark" }} value={prefs.theme} onChange={(theme) => setPrefs({ theme })} />
            <Choice name="accent" legend="Accent" options={ACCENTS} labels={{ ai: "Ai", matcha: "Matcha", fuji: "Fuji", sakura: "Sakura" }} value={prefs.accent} onChange={(accent) => setPrefs({ accent })} />
            <p className="text-caption text-muted">Saved on this device.</p>
          </section>
          <section className="glass flex flex-col items-start gap-3 p-6">
            <h2 className="font-semibold">Account</h2>
            {profile.data?.isDemo && <p className="text-small text-text2">You're in the shared demo account. Its data resets every night, and its password can't be changed.</p>}
            {error && <p role="alert" className="text-[13px] text-danger">{error}</p>}
            <button type="button" className="btn btn-outline" onClick={() => { setError(null); signOut(client).catch((e: unknown) => setError(errorText(e, "Couldn't sign out"))); }}>Sign out</button>
          </section>
        </div>
      </div>
      {adding && b && <TransactionPanel currency={b.currency} timeZone={b.timezone} onClose={() => setAdding(false)} />}
    </Shell>
  );
}

function Choice<T extends string>({ name, legend, options, labels, value, onChange }: { name: string; legend: string; options: readonly T[]; labels: Record<T, string>; value: T; onChange: (v: T) => void }) {
  return (
    <fieldset>
      <legend className="mb-1.5 text-[13px] font-medium text-text2">{legend}</legend>
      <div className="seg glass" style={{ borderRadius: 999 }}>
        {options.map((o) => <label key={o}><input type="radio" name={name} className="sr-only" checked={value === o} onChange={() => onChange(o)} />{labels[o]}</label>)}
      </div>
    </fieldset>
  );
}

function BudgetForm({ b }: { b: BudgetData }) {
  const save = useSaveBudget();
  const [form, setForm] = useState(() => toForm(b.settings));
  const [error, setError] = useState<string | null>(null);
  const change = (c: Partial<Form>) => { setForm((f) => ({ ...f, ...c })); setError(null); save.reset(); };

  let preview: ReturnType<typeof computeBudget> | null = null;
  try { preview = computeBudget(parseBudget(form), b.spends, b.today); } catch { /* mid-typing: keep the last line hidden */ }
  const short = (m: number) => formatMoneyShort(m, b.currency);

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    try {
      save.mutate(parseBudget(form));
    } catch (err) {
      setError(errorText(err, "Check the amounts"));
    }
  };

  const lines = (key: "fixed" | "variable", title: string, hint: string) => (
    <fieldset className="flex flex-col gap-2">
      <legend className="text-small font-semibold">{title}</legend>
      <p className="text-caption text-muted">{hint}</p>
      {form[key].map((l, i) => {
        const set = (c: Partial<Line>) => change({ [key]: form[key].map((x) => (x.key === l.key ? { ...x, ...c } : x)) });
        return (
          <div key={l.key} className="grid grid-cols-[1fr_120px_44px] gap-2">
            <input className="field" aria-label={`${title} ${i + 1} name`} placeholder="Name" maxLength={80} value={l.name} onChange={(e) => set({ name: e.target.value })} />
            <input className="field num" aria-label={`${title} ${i + 1} amount`} placeholder="0" inputMode="decimal" value={l.amount} onChange={(e) => set({ amount: e.target.value })} />
            <button type="button" className="round self-center" aria-label={`Remove ${l.name || "this cost"}`} onClick={() => change({ [key]: form[key].filter((x) => x.key !== l.key) })}><Icon name="close" size={18} /></button>
          </div>
        );
      })}
      <button type="button" className="btn btn-text self-start" onClick={() => change({ [key]: [...form[key], { key: nextKey++, name: "", amount: "" }] })}><Icon name="plus" size={16} />Add</button>
    </fieldset>
  );

  return (
    <form onSubmit={onSubmit} noValidate className="glass flex flex-col gap-5 p-6">
      <h2 className="font-semibold">Budget</h2>
      <label className="label">Monthly salary, after tax<input className="field num" inputMode="decimal" placeholder="0" value={form.salary} onChange={(e) => change({ salary: e.target.value })} /></label>
      {lines("fixed", "Fixed costs", "The same every month: rent, insurance, subscriptions.")}
      {lines("variable", "Estimates", "Bills that change: electricity, internet, fuel.")}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="label">Savings
          <span className="grid grid-cols-[1fr_auto] gap-2">
            <input className="field num" inputMode="decimal" placeholder="0" value={form.savings} onChange={(e) => change({ savings: e.target.value })} />
            <select className="field" aria-label="Savings unit" value={form.mode} onChange={(e) => change({ mode: e.target.value as Form["mode"], savings: "" })}><option value="percent">% of salary</option><option value="amount">Amount</option></select>
          </span>
        </label>
        <label className="label">Emergency fund<input className="field num" inputMode="decimal" placeholder="0" value={form.emergency} onChange={(e) => change({ emergency: e.target.value })} /></label>
      </div>
      {preview && (
        <p className="amt rounded-md bg-(--pill) p-4 text-small" aria-live="polite">
          {preview.overCommittedBy > 0
            ? <>That's <b>{short(preview.overCommittedBy)}</b> more than your salary, so there's no pocket money.</>
            : <>Leaves <b>{short(preview.pool)}</b> pocket money a month, and <b>{short(preview.dailyAllowance)}</b> for today.</>}
        </p>
      )}
      {(error ?? save.error) && <p role="alert" className="text-[13px] text-danger">{error ?? `Not saved. ${save.error?.message}`}</p>}
      {save.isSuccess && <p role="status" className="flex items-center gap-1.5 text-[13px] text-success"><Icon name="check" size={16} />Saved</p>}
      <button type="submit" className="btn self-start" disabled={save.isPending}>{save.isPending ? "Saving…" : "Save budget"}</button>
    </form>
  );
}
