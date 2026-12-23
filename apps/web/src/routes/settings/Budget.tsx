import { useId, useRef, useState, type FormEvent } from "react";
import { useCategories, type BudgetData } from "@financetask/api";
import { amountAdvice, computeBudget, formatMoney, monthName, parseAmount, type BudgetSettings } from "@financetask/core";
import { Link } from "react-router-dom";
import { changesIn, lineChanged, parseBudget, plain, type CostKind, type Form, type Line } from "../../lib/budgetForm";
import { symbolOf } from "../../ui/entry";
import { Icon } from "../../ui/Icon";
import { Head, panel, toned } from "./parts";

export type SaveState = { at: "idle" } | { at: "saving" } | { at: "saved"; time: string } | { at: "failed"; why: string } | { at: "wrong"; why: string };
interface Props { b: BudgetData; form: Form; change: (c: Partial<Form>) => void; state: SaveState }

const total = (ls: { amount: number }[]) => ls.reduce((t, l) => t + l.amount, 0);
const Was = ({ children }: { children: string }) => <span className="amt text-caption font-normal text-warning">● Changed · was {children}</span>;

/** An amount with its currency sign, and a mark down the side while it differs from what is saved. */
function Money({ label, sign, value, was, onChange }: { label: string; sign: string; value: string; was?: string; onChange: (v: string) => void }) {
  return (
    <label className={`label ${was ? "border-l-4 border-warning pl-2" : ""}`}>{label}
      <span className="field flex items-center gap-1"><span aria-hidden="true">{sign}</span>
        <input className="num amt w-full min-w-0 bg-transparent font-medium outline-none" inputMode="decimal" autoComplete="off" placeholder="0" value={value} onChange={(e) => onChange(e.target.value)} />
      </span>
      {was && <Was>{was}</Was>}
    </label>
  );
}

export function BudgetSection({ b, form, change, state, onSave, onDiscard, onDone }: Props & { onSave: () => void; onDiscard: () => void; onDone: () => void }) {
  const money = (m: number) => formatMoney(m, b.currency);
  const sign = symbolOf(b.currency);
  const saved = b.settings;
  const changes = changesIn(form, saved);
  let next: BudgetSettings | null = null;
  try { next = parseBudget(form); } catch { /* mid-typing: no preview until every number reads */ }
  const after = next && computeBudget(next, b.spends, b.today);
  const savings = (s: BudgetSettings) => (s.savings.mode === "percent" ? Math.round((s.monthlySalary * s.savings.value) / 100) : s.savings.value);

  const setMode = (mode: Form["mode"]) => {
    const salary = next?.monthlySalary ?? 0, now = next ? savings(next) : 0;
    change({ mode, savings: mode === "amount" ? plain(now) : salary > 0 ? String(Math.min(100, Math.round((now / salary) * 10000) / 100)) : "" });
  };
  const onSubmit = (e: FormEvent) => { e.preventDefault(); if (changes.total > 0 && state.at !== "saving") onSave(); };

  const effects = after && [
    after.overCommittedBy > 0
      ? { k: "More than your salary by", from: b.overCommittedBy, to: after.overCommittedBy, bad: true }
      : { k: `Pocket money for ${monthName(b.today.slice(0, 7))}`, from: b.pool, to: after.pool },
    { k: "Today's amount", from: b.dailyAllowance, to: after.dailyAllowance },
    ...(after.daysRemaining > 1 ? [{ k: "Tomorrow's daily amount", from: b.tomorrowAllowance, to: after.tomorrowAllowance }] : []),
  ];

  return (
    <form onSubmit={onSubmit} noValidate className="contents">
      <Head title="Budget"><span className="text-caption text-text2">Nothing changes until you press Save</span></Head>
      <fieldset disabled={state.at === "saving"} className="flex flex-col gap-3.5 disabled:opacity-60">
        <Money label="Salary, after tax" sign={sign} value={form.salary} was={changes.salary ? money(saved.monthlySalary) : undefined} onChange={(salary) => change({ salary })} />
        <div className="grid grid-cols-2 items-start gap-2.5 sm:grid-cols-4">
          <Total to="/settings/costs" label="Fixed costs" amount={next && money(total(next.fixed))} changed={changes.fixed} />
          <Total to="/settings/bills" label="Changing bills" amount={next && money(total(next.variable))} changed={changes.variable} />
          <div className={`label ${changes.savings ? "border-l-4 border-warning pl-2" : ""}`}>
            <span className="truncate">Savings{form.mode === "percent" && next && <> · <span className="amt">{money(savings(next))}</span></>}</span>
            <span className="field flex items-center gap-1 pr-1!">
              <input className={`num w-full min-w-0 bg-transparent font-medium outline-none ${form.mode === "amount" ? "amt" : ""}`} aria-label="Savings" inputMode="decimal" autoComplete="off" placeholder="0" value={form.savings} onChange={(e) => change({ savings: e.target.value })} />
              <select className="h-11 flex-none cursor-pointer rounded-xl bg-transparent text-small" aria-label="Savings unit" value={form.mode} onChange={(e) => setMode(e.target.value as Form["mode"])}><option value="percent">%</option><option value="amount">{sign}</option></select>
            </span>
            {changes.savings && <Was>{saved.savings.mode === "percent" ? `${saved.savings.value}%` : money(saved.savings.value)}</Was>}
          </div>
          <Money label="Emergency fund" sign={sign} value={form.emergency} was={changes.emergency ? money(saved.emergencyFund) : undefined} onChange={(emergency) => change({ emergency })} />
        </div>
      </fieldset>
      {effects && (
        <dl className="overflow-hidden rounded-[18px] border border-border" aria-label="What this changes">
          {effects.map((r, i) => (
            <div key={r.k} className={`flex min-h-11 items-center justify-between gap-3 px-3.5 py-1.5 ${i ? "border-t border-border" : ""}`}>
              <dt className="text-small text-text2">{r.k}</dt>
              <dd className="num amt text-right text-small">{r.from !== r.to && <span className="whitespace-nowrap text-text2">{money(r.from)} → </span>}<b className={`whitespace-nowrap font-semibold ${r.bad ? "text-danger" : ""}`}>{money(r.to)}</b></dd>
            </div>
          ))}
        </dl>
      )}
      <p className="text-caption text-text2">A saved change counts for the whole month, so today's amount moves too.</p>
      <SaveBar state={state} changes={changes.total} daily={money(b.dailyAllowance)} onDiscard={onDiscard} onDone={onDone} />
    </form>
  );
}

const Total = ({ to, label, amount, changed }: { to: string; label: string; amount: string | null; changed: number }) => (
  <div className={`label ${changed ? "border-l-4 border-warning pl-2" : ""}`}>{label}
    <Link to={to} aria-label={`Edit ${label.toLowerCase()}`} className="field flex items-center justify-between gap-1 pr-2!"><span className="num amt truncate font-medium">{amount ?? "—"}</span><Icon name="next" size={16} /></Link>
    {changed > 0 && <span className="text-caption font-normal text-warning">● {changed} {changed === 1 ? "change" : "changes"}</span>}
  </div>
);

function SaveBar({ state, changes, daily, onDiscard, onDone }: { state: SaveState; changes: number; daily: string; onDiscard: () => void; onDone: () => void }) {
  if (state.at === "idle" && changes === 0) return null;
  const bad = state.at === "failed" || state.at === "wrong";
  const look = bad ? "bad" : state.at === "saved" ? "ok" : state.at === "saving" ? null : "warn";
  const [title, detail] =
    state.at === "saving" ? ["Saving…", "Fields are locked for a moment so nothing half-typed goes in."]
    : state.at === "saved" ? [`Saved at ${state.time}`, <>Your amount for today is now <span className="amt">{daily}</span>.</>]
    : state.at === "failed" ? ["Couldn't save", `Your edits are kept here so you can try again. ${state.why}`]
    : state.at === "wrong" ? ["Check one thing first", state.why]
    : [`${changes} unsaved ${changes === 1 ? "change" : "changes"}`, "Your allowance won't change while you type. Save when the number is right."];
  return (
    <div className={panel} style={look ? toned(look) : { background: "var(--color-surface2)", borderColor: "var(--color-border)" }}>
      <div role={bad ? "alert" : "status"} className="flex items-start gap-2.5">
        <span className={`mt-px flex-none ${bad ? "text-danger" : look === "ok" ? "text-success" : look === "warn" ? "text-warning" : "spin text-primary"}`}><Icon name={look === "ok" ? "check" : look === null ? "spinner" : "warn"} /></span>
        <span className="flex min-w-0 flex-col gap-0.5"><b className="text-small font-semibold">{title}</b><span className="text-caption text-text2">{detail}</span></span>
      </div>
      <div className="flex flex-wrap justify-end gap-2">
        {state.at === "saved" ? <button type="button" className="btn min-h-11!" onClick={onDone}>Done</button> : (
          <>
            {state.at !== "saving" && <button type="button" className="btn btn-outline min-h-11!" onClick={onDiscard}>{state.at === "failed" ? "Discard edits" : "Discard"}</button>}
            <button type="submit" className="btn min-h-11!" disabled={state.at === "saving"}>{state.at === "saving" ? "Saving…" : state.at === "failed" ? "Try again" : "Save budget"}</button>
          </>
        )}
      </div>
    </div>
  );
}

const WORDS = {
  fixed: { title: "Fixed costs", one: "fixed cost", amount: "Amount", meta: "Monthly", intro: null, none: "No fixed costs yet: rent, a maid, insurance, subscriptions." },
  variable: { title: "Changing bills", one: "changing bill", amount: "Estimate", meta: "Monthly estimate", intro: "Bills that change each month. The estimate is held back from your pocket money", none: "No changing bills yet: electricity, internet, gas." },
};
let added = 0;

/** One list of monthly costs. Everything here waits for Save in Budget. */
export function CostsSection({ kind, b, form, change, state }: Props & { kind: CostKind }) {
  const w = WORDS[kind];
  const money = (m: number) => formatMoney(m, b.currency);
  const [open, setOpen] = useState<Line | "new" | null>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const lines = form[kind];
  const filed = useCategories().data?.filter((c) => c.kind === "variable").map((c) => c.name) ?? [];
  const waiting = lines.filter(lineChanged).length;
  const put = (line: Line) => change({ [kind]: lines.some((l) => l.key === line.key) ? lines.map((l) => (l.key === line.key ? line : l)) : [...lines, line] });
  const close = () => { setOpen(null); setTimeout(() => opener.current?.focus()); };

  return (
    <>
      <Head title={w.title}><span className="num text-[13px] text-text2"><span className="amt">{money(total(b.settings[kind]))}</span> a month{waiting > 0 && ` · ${waiting} ${waiting === 1 ? "change" : "changes"} to save`}</span></Head>
      {w.intro && <p className="text-small text-text2">{w.intro}{filed.length > 0 ? `, so a real bill filed under ${filed.slice(0, 3).join(" or ")} doesn't touch today's amount.` : "."}</p>}
      <fieldset disabled={state.at === "saving"} className="flex flex-col gap-3 disabled:opacity-60">
        {lines.length === 0 ? <p className="text-small text-text2">{w.none}</p> : (
          <ul>
            {lines.map((l) => {
              const amount = parseAmount(l.amount) ?? 0;
              const changed = lineChanged(l);
              return (
                <li key={l.key} className="flex min-h-16 items-center gap-2.5 border-t border-border py-1.5">
                  <button type="button" disabled={l.removed} aria-label={`Edit ${l.name}`} onClick={() => setOpen(l)} className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-2.5 text-left disabled:cursor-default">
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className={`truncate text-small font-semibold ${l.removed ? "text-text2 line-through" : ""}`}>{l.name}</span>
                      <span className={`text-caption ${changed && !l.removed ? "text-warning" : "text-text2"}`}>
                        {l.removed ? (l.was ? "Removed · counts until you save" : "Removed · it was never saved") : !l.was ? "● New · counts once you save" : changed ? <>● Changed · was {l.was.name !== l.name && `${l.was.name}, `}<span className="amt">{money(l.was.amount)}</span></> : w.meta}
                      </span>
                    </span>
                    <span className={`num amt whitespace-nowrap text-small font-semibold ${l.removed ? "text-text2" : ""}`}>{money(amount)}</span>
                  </button>
                  {/* One button in both states, so keyboard focus stays put after removing. */}
                  <button type="button" className={l.removed ? "btn btn-text" : "round text-text2"} aria-label={`${l.removed ? "Undo removing" : "Remove"} ${l.name}`} onClick={() => { put({ ...l, removed: !l.removed }); if (open !== "new" && open?.key === l.key) setOpen(null); }}>{l.removed ? "Undo" : <Icon name="close" size={18} />}</button>
                </li>
              );
            })}
          </ul>
        )}
        {open
          ? <CostCard key={open === "new" ? "new" : open.key} line={open === "new" ? null : open} words={w} sign={symbolOf(b.currency)} onCancel={close} onKeep={(name, amount) => { put(open === "new" ? { key: `new-${added++}`, name, amount } : { ...open, name, amount }); close(); }} />
          : <button ref={opener} type="button" className="btn btn-outline min-h-11! self-start" onClick={() => setOpen("new")}><Icon name="plus" size={18} />Add a {w.one}</button>}
      </fieldset>
      <p className="text-caption text-text2">Adding, changing or removing waits for Save in Budget, like every other budget number.{waiting > 0 && <> <Link className="link text-caption!" to="/settings/budget">Review and save</Link></>}</p>
    </>
  );
}

function CostCard({ line, words, sign, onKeep, onCancel }: { line: Line | null; words: (typeof WORDS)[CostKind]; sign: string; onKeep: (name: string, amount: string) => void; onCancel: () => void }) {
  const id = useId();
  const [name, setName] = useState(line?.name ?? "");
  const [amount, setAmount] = useState(line?.amount ?? "");
  const [wrong, setWrong] = useState<{ name?: string; amount?: string }>({});
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    const w = { name: name.trim() ? undefined : "Give it a name", amount: parseAmount(amount) === null ? amountAdvice(amount) : undefined };
    if (w.name || w.amount) setWrong(w);
    else onKeep(name.trim(), amount.trim());
  };
  return (
    <form onSubmit={onSubmit} noValidate aria-labelledby={id} onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); onCancel(); } }} className={`${panel} border-dashed! border-(--past)!`}>
      <b id={id} className="text-small font-semibold">{line ? `Change ${line.name}` : `New ${words.one}`}</b>
      <div className="grid items-start gap-2.5 sm:grid-cols-[1.4fr_1fr]">
        <label className="label">Name<input autoFocus className="field" maxLength={80} autoComplete="off" aria-invalid={!!wrong.name} value={name} onChange={(e) => { setName(e.target.value); setWrong({}); }} />{wrong.name && <span role="alert" className="text-caption text-danger">{wrong.name}</span>}</label>
        <label className="label">{words.amount} a month
          <span className="field flex items-center gap-1"><span aria-hidden="true">{sign}</span><input className="num amt w-full min-w-0 bg-transparent outline-none" inputMode="decimal" autoComplete="off" placeholder="0" aria-invalid={!!wrong.amount} value={amount} onChange={(e) => { setAmount(e.target.value); setWrong({}); }} /></span>
          {wrong.amount && <span role="alert" className="text-caption text-danger">{wrong.amount}</span>}
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-2"><button type="submit" className="btn min-h-11!"><span className="max-w-[220px] truncate">{line ? "Update" : name.trim() ? `Add ${name.trim()}` : "Add"}</span></button><button type="button" className="btn btn-text" onClick={onCancel}>Cancel</button></div>
    </form>
  );
}
