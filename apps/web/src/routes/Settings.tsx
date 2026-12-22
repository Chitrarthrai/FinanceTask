import { useState, type FormEvent } from "react";
import { changePassword, exportRows, signOut, signOutEverywhere, useApiClient, useBudget, useProfile, useSaveBudget, useSaveProfile, type BudgetData, type Profile } from "@financetask/api";
import { computeBudget, errorText, formatMoneyShort, fromMinor, monthName, toMinor, type BudgetSettings, type CurrencyCode } from "@financetask/core";
import { useNavigate } from "react-router-dom";
import { download, toCsv } from "../lib/csv";
import { ACCENTS, HEROES, THEMES, usePrefs, VISUALS } from "../lib/prefs";
import { Icon } from "../ui/Icon";
import { Shell } from "../ui/Shell";
import { goodPassword, PASSWORD_HINT } from "./Login";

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
  const budget = useBudget();
  const profile = useProfile();
  const navigate = useNavigate();
  const b = budget.data;
  const p = profile.data;

  return (
    <Shell kicker="Profile · Budget · Preferences · Security · Data" title="Settings" onAdd={() => navigate("/transactions", { state: { add: true } })}>
      <div className="flex max-w-[1240px] flex-col gap-5">
        {p?.isDemo && (
          <div role="note" className="flex flex-wrap items-center gap-2.5 rounded-[18px] border border-warning/40 bg-warning/15 px-4 py-3">
            <span className="inline-flex min-h-6 items-center rounded-full bg-warning px-2 text-[11px] font-semibold text-bg">Demo account · data resets nightly</span>
            <span className="text-[13px] text-text2">Export and password changes are switched off in the demo.</span>
          </div>
        )}
        <div className="grid items-start gap-5 lg:grid-cols-2">
          <div className="flex min-w-0 flex-col gap-5">
            {p ? <ProfileForm key={p.fullName} p={p} /> : <Waiting query={profile} what="your profile" />}
            {b ? <BudgetForm b={b} /> : <Waiting query={budget} what="your budget" />}
          </div>
          <div className="flex min-w-0 flex-col gap-5">
            <Preferences p={p} />
            {p && <Security demo={p.isDemo} />}
            {p && <Data demo={p.isDemo} />}
          </div>
        </div>
      </div>
    </Shell>
  );
}

const card = "glass flex flex-col gap-3 p-4";

const Waiting = ({ query, what }: { query: { error: Error | null; refetch: () => unknown }; what: string }) => (
  <div className={card} role={query.error ? "alert" : "status"}>
    {query.error ? <><p>{`Couldn't load ${what}. ${query.error.message}`}</p><button type="button" className="btn btn-outline self-start" onClick={() => void query.refetch()}>Try again</button></> : `Loading ${what}…`}
  </div>
);

const Failure = ({ error }: { error: Error | string | null }) => (error ? <p role="alert" className="text-[13px] text-danger">{typeof error === "string" ? error : `Not saved. ${error.message}`}</p> : null);
const Saved = ({ show, children = "Saved" }: { show: boolean; children?: string }) => (show ? <p role="status" className="flex items-center gap-1.5 text-[13px] text-success"><Icon name="check" size={16} />{children}</p> : null);

function ProfileForm({ p }: { p: Profile }) {
  const save = useSaveProfile();
  const [name, setName] = useState(p.fullName ?? "");
  const shown = p.fullName?.trim() || p.email || "You";
  const changed = name.trim() !== (p.fullName ?? "");
  return (
    <form className={card} onSubmit={(e) => { e.preventDefault(); save.mutate({ fullName: name, timezone: p.timezone, currency: p.currency }); }}>
      <h2 className="font-semibold">Profile</h2>
      <div className="flex items-center gap-3.5">
        <span className="grid size-14 flex-none place-items-center rounded-full bg-(--pill) font-display text-h2 font-bold" aria-hidden="true">{shown[0].toUpperCase()}</span>
        <div className="min-w-0"><b className="block truncate font-semibold">{shown}</b><span className="block truncate text-[13px] text-text2">{p.email}</span></div>
      </div>
      <div className="grid gap-2.5 sm:grid-cols-2">
        <label className="label">Name<input className="field" maxLength={80} autoComplete="name" value={name} onChange={(e) => { setName(e.target.value); save.reset(); }} /></label>
        <label className="label">Email<input className="field opacity-70" value={p.email ?? ""} disabled /></label>
      </div>
      <Failure error={save.error} />
      {changed && <button type="submit" className="btn self-start" disabled={save.isPending}>{save.isPending ? "Saving…" : "Save name"}</button>}
    </form>
  );
}

const SWATCH = { ai: ["#1F4E79", "#86B6DB"], matcha: ["#3D6B2F", "#9DC88A"], fuji: ["#5B4B8A", "#B7A8E0"], sakura: ["#9A4659", "#EBAAB7"] };
const CURRENCIES: Record<CurrencyCode, string> = { INR: "₹ Indian rupee (INR)", USD: "$ US dollar (USD)", EUR: "€ Euro (EUR)", GBP: "£ British pound (GBP)", JPY: "¥ Japanese yen (JPY)", AUD: "A$ Australian dollar (AUD)" };

function Preferences({ p }: { p?: Profile }) {
  const [prefs, setPrefs] = usePrefs();
  const save = useSaveProfile();
  const zones = p ? [...new Set([p.timezone, ...Intl.supportedValuesOf("timeZone")])] : [];
  const change = (c: { timezone?: string; currency?: string }) => p && save.mutate({ fullName: p.fullName, timezone: p.timezone, currency: p.currency, ...c });
  return (
    <section className={`${card} gap-3.5!`}>
      <h2 className="font-semibold">Preferences</h2>
      <Choice name="theme" legend="Theme" options={THEMES} labels={{ system: "System", light: "Light", dark: "Dark", money: "Money" }} value={prefs.theme} onChange={(theme) => setPrefs({ theme })} hint="Money: dark ground; the aurora mixes colours by how today is going (calm, streak, tight, over, reserve). Buttons and text stay the same." />
      <fieldset>
        <legend className="mb-1.5 text-[13px] font-medium text-text2">Accent blend</legend>
        <div className="grid grid-cols-4 gap-2.5">
          {ACCENTS.map((a) => (
            <label key={a} className="swatch">
              <input type="radio" name="accent" className="sr-only" checked={prefs.accent === a} onChange={() => setPrefs({ accent: a })} />
              <span className="size-[22px] rounded-full" style={{ background: `light-dark(${SWATCH[a][0]}, ${SWATCH[a][1]})` }} aria-hidden="true" />
              {a[0].toUpperCase() + a.slice(1)}
            </label>
          ))}
        </div>
      </fieldset>
      <Choice name="hero" legend="Home hero" options={HEROES} labels={{ orb: "Orb", galaxy: "Milky Way", alternate: "Alternate" }} value={prefs.hero} onChange={(hero) => setPrefs({ hero })} hint="Milky Way: your categories orbit today's money. Alternate shows a different one each day." />
      <Choice name="visuals" legend="Visuals" options={VISUALS} labels={{ full: "Full", lite: "Lite", off: "Off" }} value={prefs.visuals} onChange={(visuals) => setPrefs({ visuals })} hint="Lite: still aurora, static orb, no blur. Off: a plain background and a flat ring. Reduce motion on your device always wins." />
      <label className="flex min-h-11 items-center justify-between gap-3">
        <span><span className="block text-[13px]">Privacy mode</span><span className="block text-caption text-text2">Blur every amount</span></span>
        <input type="checkbox" role="switch" className="switch" checked={prefs.privacy} onChange={(e) => setPrefs({ privacy: e.target.checked })} />
      </label>
      <p className="text-caption text-muted">The choices above are kept on this device.</p>
      {p && (
        <div className="grid gap-2.5 sm:grid-cols-2">
          <label className="label">Currency
            <select className="field" value={p.currency} disabled={save.isPending} onChange={(e) => change({ currency: e.target.value })}>{Object.entries(CURRENCIES).map(([c, l]) => <option key={c} value={c}>{l}</option>)}</select>
          </label>
          <label className="label">Time zone
            <select className="field" value={p.timezone} disabled={save.isPending} onChange={(e) => change({ timezone: e.target.value })}>{zones.map((z) => <option key={z}>{z}</option>)}</select>
          </label>
        </div>
      )}
      <p className="text-caption text-text2">Changing the currency changes the symbol. Amounts aren't converted.</p>
      <Failure error={save.error} />
      <Saved show={save.isSuccess} />
    </section>
  );
}

function Security({ demo }: { demo: boolean }) {
  const client = useApiClient();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [changed, setChanged] = useState(false);

  const run = async (action: () => Promise<void>, fallback: string) => {
    setBusy(true);
    setError(null);
    setChanged(false);
    try {
      await action();
    } catch (e) {
      setError(errorText(e, fallback));
    } finally {
      setBusy(false);
    }
  };
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!goodPassword(next)) return setError(`${PASSWORD_HINT}.`);
    void run(async () => {
      await changePassword(client, current, next);
      setCurrent("");
      setNext("");
      setChanged(true);
    }, "Couldn't change the password");
  };

  return (
    <section className={card}>
      <h2 className="font-semibold">Security</h2>
      <form onSubmit={onSubmit} className="flex flex-col gap-2.5">
        <label className="label">Current password<input className="field" type="password" autoComplete="current-password" required disabled={demo} value={current} onChange={(e) => setCurrent(e.target.value)} /></label>
        <label className="label">New password<input className="field" type="password" autoComplete="new-password" required disabled={demo} value={next} onChange={(e) => setNext(e.target.value)} /></label>
        <button type="submit" className="btn btn-outline" disabled={demo || busy}>Change password</button>
        <span className="text-caption text-text2">{demo ? "Off in the demo: there's no real account to protect." : PASSWORD_HINT}</span>
      </form>
      <Failure error={error} />
      <Saved show={changed}>Password changed</Saved>
      <div className="flex flex-col gap-2.5 border-t border-border pt-3">
        <button type="button" className="btn btn-outline" disabled={busy} onClick={() => void run(() => signOut(client), "Couldn't sign out")}>Sign out</button>
        {!demo && <button type="button" className="btn btn-outline" disabled={busy} onClick={() => void run(() => signOutEverywhere(client), "Couldn't sign out")}>Sign out everywhere</button>}
        <span className="text-caption text-text2">{demo ? "This only signs you out. Other visitors keep using the demo." : "Everywhere also signs out your other browsers and phones."}</span>
      </div>
    </section>
  );
}

function Data({ demo }: { demo: boolean }) {
  const client = useApiClient();
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  const [error, setError] = useState<string | null>(null);
  const onExport = async () => {
    setState("busy");
    setError(null);
    try {
      // Read everything first, so a failure never leaves half an export behind.
      const tables = ["transactions", "tasks", "notes"] as const;
      const rows = await Promise.all(tables.map((t) => exportRows(client, t)));
      tables.forEach((t, i) => rows[i].length > 0 && download(`financetask-${t}.csv`, toCsv(rows[i])));
      setState("done");
    } catch (e) {
      setState("idle");
      setError(errorText(e, "Couldn't export"));
    }
  };
  return (
    <section className={card}>
      <h2 className="font-semibold">Data</h2>
      <div className="flex items-center justify-between gap-2.5">
        <span><span className="block text-[13px]">Export all data as CSV</span><span className="block text-caption text-text2">{demo ? "Locked in the demo. Sign up to export your own data." : "One file each for transactions, tasks and notes."}</span></span>
        <button type="button" className="btn btn-outline" disabled={demo || state === "busy"} onClick={() => void onExport()}>{state === "busy" ? "Exporting…" : "Export CSV"}</button>
      </div>
      <Failure error={error} />
      <Saved show={state === "done"}>Downloaded</Saved>
    </section>
  );
}

function Choice<T extends string>({ name, legend, options, labels, value, onChange, hint }: { hint?: string; name: string; legend: string; options: readonly T[]; labels: Record<T, string>; value: T; onChange: (v: T) => void }) {
  return (
    <fieldset>
      <legend className="mb-1.5 text-[13px] font-medium text-text2">{legend}</legend>
      <div className="seg glass" style={{ borderRadius: 999 }}>
        {options.map((o) => <label key={o}><input type="radio" name={name} className="sr-only" checked={value === o} onChange={() => onChange(o)} />{labels[o]}</label>)}
      </div>
      {hint && <p className="mt-1.5 text-caption text-text2">{hint}</p>}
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
          <div key={l.key} className="grid grid-cols-[minmax(0,1fr)_110px_44px] sm:grid-cols-[minmax(0,1fr)_130px_44px] gap-2">
            <input className="field" aria-label={`${title} ${i + 1} name`} placeholder="Name" maxLength={80} value={l.name} onChange={(e) => set({ name: e.target.value })} />
            <input className="field num text-right" aria-label={`${title} ${i + 1} amount`} placeholder="0" inputMode="decimal" value={l.amount} onChange={(e) => set({ amount: e.target.value })} />
            <button type="button" className="round self-center" aria-label={`Remove ${l.name || "this cost"}`} onClick={() => change({ [key]: form[key].filter((x) => x.key !== l.key) })}><Icon name="close" size={18} /></button>
          </div>
        );
      })}
      <button type="button" className="btn btn-text self-start" onClick={() => change({ [key]: [...form[key], { key: nextKey++, name: "", amount: "" }] })}><Icon name="plus" size={16} />Add</button>
    </fieldset>
  );

  return (
    <form onSubmit={onSubmit} noValidate className={card}>
      <h2 className="font-semibold">Budget</h2>
      <label className="label">Monthly salary, after tax<input className="field num" inputMode="decimal" placeholder="0" value={form.salary} onChange={(e) => change({ salary: e.target.value })} /></label>
      {lines("fixed", "Fixed costs", "The same every month: rent, insurance, subscriptions.")}
      {lines("variable", "Variable estimates", "Bills that change: electricity, internet, fuel.")}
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
        <div className="glass-raised amt flex flex-wrap items-center justify-between gap-x-3 px-3.5 py-3" aria-live="polite">
          <span className="text-[13px]">{preview.overCommittedBy > 0 ? "More than your salary by" : `Pocket money for ${monthName(b.today.slice(0, 7))}`}</span>
          <b className={`num text-h2 ${preview.overCommittedBy > 0 ? "text-danger" : ""}`}>{short(preview.overCommittedBy > 0 ? preview.overCommittedBy : preview.pool)}</b>
          <span className="w-full text-caption text-text2">{short(preview.dailyAllowance)} for today once you save.</span>
        </div>
      )}
      {(error ?? save.error) && <p role="alert" className="text-[13px] text-danger">{error ?? `Not saved. ${save.error?.message}`}</p>}
      {save.isSuccess && <p role="status" className="flex items-center gap-1.5 text-[13px] text-success"><Icon name="check" size={16} />Saved</p>}
      <button type="submit" className="btn self-start" disabled={save.isPending}>{save.isPending ? "Saving…" : "Save budget"}</button>
    </form>
  );
}
