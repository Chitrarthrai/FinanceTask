import { Fragment, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { lineCategory, useCategories, useTransactions, type BudgetData } from "@financetask/api";
import { amountAdvice, budgetOn, costStatus, formatMoney, formatMoneyShort, monthlyShare, monthName, nearDate, nth, parseAmount, planAfter, shortDate, type BudgetLine, type BudgetSettings, type LocalDate } from "@financetask/core";
import { Link } from "react-router-dom";
import { useLeaveWarning } from "../../lib/useLeaveWarning";
import { changesIn, lineChanged, parseBudget, plain, type CostKind, type Form, type Line } from "../../lib/budgetForm";
import { symbolOf } from "../../ui/entry";
import { Icon } from "../../ui/Icon";
import { Head, panel, toned } from "./parts";

export type SaveState = { at: "idle" } | { at: "saving" } | { at: "saved"; time: string } | { at: "failed"; why: string; refused: boolean } | { at: "wrong"; why: string };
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
  // The day a save would count from, with the budget as it is now and as it would be. Spends logged for a later day don't belong in it yet.
  const plan = planAfter(b.plan, next ?? saved, b.today);
  const first = plan.startsOn === b.today;
  const known = b.spends.filter((s) => s.localDate <= b.today);
  const before = budgetOn(b.plan, known, plan.startsOn);
  const after = next && budgetOn(plan.plan, known, plan.startsOn);
  const savings = (s: BudgetSettings) => (s.savings.mode === "percent" ? Math.round((s.monthlySalary * s.savings.value) / 100) : s.savings.value);

  const setMode = (mode: Form["mode"]) => {
    const salary = next?.monthlySalary ?? 0, now = next ? savings(next) : 0;
    change({ mode, savings: mode === "amount" ? plain(now) : salary > 0 ? String(Math.min(100, Math.round((now / salary) * 10000) / 100)) : "" });
  };
  const onSubmit = (e: FormEvent) => { e.preventDefault(); if (changes.total > 0 && state.at !== "saving") onSave(); };

  const effects = after && [
    after.overCommittedBy > 0
      ? { k: "More than your salary by", from: before.overCommittedBy, to: after.overCommittedBy, bad: true }
      : { k: `Pocket money for ${monthName(plan.startsOn.slice(0, 7))}${first || plan.startsOn.endsWith("-01") ? "" : " · from tomorrow"}`, from: before.pool, to: after.pool },
    ...(first
      ? [{ k: "Today's amount", from: before.dailyAllowance, to: after.dailyAllowance }, ...(after.daysRemaining > 1 ? [{ k: "Tomorrow's daily amount", from: before.tomorrowAllowance, to: after.tomorrowAllowance }] : [])]
      : [{ k: "Tomorrow's daily amount", from: before.dailyAllowance, to: after.dailyAllowance }, { k: "Today", from: b.dailyAllowance, to: b.dailyAllowance, note: " · unchanged" }]),
  ];

  return (
    <form onSubmit={onSubmit} noValidate className="contents">
      <Head title="Budget"><span className="text-caption text-text2">Nothing changes until you press Save</span></Head>
      <div className="grid grid-cols-1 items-start gap-x-6 gap-y-3.5 xl:grid-cols-[minmax(0,1fr)_minmax(0,400px)]">
      <fieldset disabled={state.at === "saving"} className="flex min-w-0 flex-col gap-3.5 disabled:opacity-60">
        <Money label="Salary, after tax" sign={sign} value={form.salary} was={changes.salary ? money(saved.monthlySalary) : undefined} onChange={(salary) => change({ salary })} />
        <label className={`label ${changes.payday ? "border-l-4 border-warning pl-2" : ""}`}>Credited on
          <select className="field" value={form.payday ?? 1} onChange={(e) => change({ payday: Number(e.target.value) })}>
            {DAYS.map((d) => <option key={d} value={d}>{nth(d)} of the month{d > 28 ? ", or its last day" : ""}</option>)}
          </select>
          {changes.payday && <span className="text-caption font-normal text-warning">● Changed · was the {nth(saved.salaryDay ?? 1)}</span>}
          {(form.payday ?? 1) !== 1 && <span className="text-caption font-normal text-text2">Your budget still runs from the 1st to the end of each month.</span>}
        </label>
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
      <div className="flex min-w-0 flex-col gap-3.5">
      {effects && (
        <dl className="overflow-hidden rounded-[18px] border border-border" aria-label="What this changes">
          {effects.map((r, i) => (
            <div key={r.k} className={`flex min-h-11 items-center justify-between gap-3 px-3.5 py-1.5 ${i ? "border-t border-border" : ""}`}>
              <dt className="text-small text-text2">{r.k}</dt>
              <dd className="num amt text-right text-small">{r.from !== r.to && <span className="whitespace-nowrap text-text2">{money(r.from)} → </span>}<b className={`whitespace-nowrap font-semibold ${r.bad ? "text-danger" : ""}`}>{money(r.to)}{"note" in r && r.note}</b></dd>
            </div>
          ))}
        </dl>
      )}
      {after && after.overCommittedBy === 0 && after.poolRemaining < 0 && <p className="text-caption text-warning">You've already spent <span className="amt">{money(-after.poolRemaining)}</span> more than this budget has for {monthName(plan.startsOn.slice(0, 7))}.</p>}
      <p className="text-caption text-text2">{first ? "Your first budget counts from today. Later changes start the day after you save them." : <>Changes apply from tomorrow; today stays <span className="amt">{money(b.dailyAllowance)}</span>.</>}</p>
      </div>
      </div>
      <SaveBar state={state} changes={changes.total} saved={first ? <>Your amount for today is now <span className="amt">{money(b.dailyAllowance)}</span>.</> : <>From tomorrow your daily amount is <span className="amt">{money(before.dailyAllowance)}</span>. Today stays <span className="amt">{money(b.dailyAllowance)}</span>.</>} onDiscard={onDiscard} onDone={onDone} />
    </form>
  );
}

const Total = ({ to, label, amount, changed }: { to: string; label: string; amount: string | null; changed: number }) => (
  <div className={`label ${changed ? "border-l-4 border-warning pl-2" : ""}`}>{label}
    <Link to={to} aria-label={`Edit ${label.toLowerCase()}`} className="field flex items-center justify-between gap-1 pr-2!"><span className="num amt truncate font-medium max-[359px]:text-[13px]">{amount ?? "—"}</span><Icon name="next" size={16} /></Link>
    {changed > 0 && <span className="text-caption font-normal text-warning">● {changed} {changed === 1 ? "change" : "changes"}</span>}
  </div>
);

function SaveBar({ state, changes, saved, onDiscard, onDone }: { state: SaveState; changes: number; saved: ReactNode; onDiscard: () => void; onDone: () => void }) {
  if (state.at === "idle" && changes === 0) return null;
  const bad = state.at === "failed" || state.at === "wrong";
  const look = bad ? "bad" : state.at === "saved" ? "ok" : state.at === "saving" ? null : "warn";
  const [title, detail] =
    state.at === "saving" ? ["Saving…", "Fields are locked for a moment so nothing half-typed goes in."]
    : state.at === "saved" ? [`Saved at ${state.time}`, saved]
    : state.at === "failed" ? ["Couldn't save", `${state.refused ? "Nothing changed. Your old budget still applies. " : ""}Your edits are kept here so you can try again. ${state.why}`]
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
  fixed: { title: "Fixed costs", one: "fixed cost", amount: "Amount", meta: "Monthly", yearly: "Yearly", intro: null, none: "No fixed costs yet: rent, a maid, insurance, subscriptions." },
  variable: { title: "Changing bills", one: "changing bill", amount: "Estimate", meta: "Estimate", yearly: "Yearly estimate", intro: "Bills that change each month. The estimate is held back from your pocket money", none: "No changing bills yet: electricity, internet, gas." },
};
let added = 0;
const DAYS = Array.from({ length: 31 }, (_, i) => i + 1);
const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);
const monthDate = (month: number, day = 1) => shortDate(`2024-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`);
const daysIn = (month: number) => new Date(Date.UTC(2024, month, 0)).getUTCDate();
const dueText = (l: Line) => (!l.day ? "" : l.yearly ? (l.month ? ` · due ${monthDate(l.month, Math.min(l.day, daysIn(l.month)))}` : "") : ` · due ${nth(l.day)}`);

const dueOf = (l: Pick<Line, "yearly" | "day" | "month">) => dueText(l as Line).replace(" · due ", "") || "no fixed day";
/** What a changed cost was before: only the parts that differ. */
function WasLine({ line: l, was, money }: { line: Line; was: BudgetLine; money: (m: number) => string }) {
  const yearly = was.yearly !== undefined, old = was.yearly ?? was.amount;
  const swapped = !!l.yearly !== yearly;
  const now = dueOf(l), before = dueOf({ yearly, day: was.dueDay, month: was.dueMonth });
  const parts: ReactNode[] = [];
  if (l.name !== was.name) parts.push(`was ${was.name}`);
  if (swapped || parseAmount(l.amount) !== old) parts.push(<>was <span className="amt">{money(old)}</span>{swapped && (yearly ? " a year" : " a month")}</>);
  if (now !== before) parts.push(`${l.day ? `due ${now}` : "no fixed due day"}, was ${before}`);
  return <>● Changed{parts.map((p, i) => <Fragment key={i}> · {p}</Fragment>)}</>;
}

/** Whether this month's payments cover a cost. `null`: there is no category to find them in, or two costs share it. */
function costTag(line: BudgetLine, payments: { localDate: LocalDate; amount: number }[] | null, today: LocalDate, short: (m: number) => string) {
  const s = costStatus(line, payments ?? [], today);
  if (s.paidOn && s.expected === 0) return { tone: "var(--color-success)", text: `Paid ${shortDate(s.paidOn)}` };
  if (s.paidOn) return { tone: "var(--color-warning)", text: `${short(s.expected)} more expected`, amt: true };
  if (!s.due) return null;
  if (s.due < today && !payments) return { tone: "var(--color-text2)", text: "Can't tell if it's paid" };
  return { tone: "var(--color-warning)", text: `${s.due < today ? "Was due" : "Due"} ${nearDate(s.due, today)}` };
}

/** One list of monthly costs. Everything here waits for Save in Budget. */
export function CostsSection({ kind, b, form, change, state }: Props & { kind: CostKind }) {
  const w = WORDS[kind];
  const money = (m: number) => formatMoney(m, b.currency);
  const [open, setOpen] = useState<Line | "new" | null>(null);
  const [clash, setClash] = useState<string | null>(null); // the removed cost that can't come back
  const opener = useRef<HTMLButtonElement>(null);
  const lines = form[kind];
  const categories = useCategories().data;
  const transactions = useTransactions(b.today.slice(0, 7)).data;
  const paymentsOf = (line: BudgetLine) => {
    const c = categories && lineCategory(line, categories);
    const shared = c && [...b.settings.fixed, ...b.settings.variable].filter((l) => lineCategory(l, categories)?.id === c.id).length > 1;
    return c && !shared && transactions ? transactions.filter((t) => t.categoryId === c.id && t.type === "expense" && t.reviewStatus === "approved" && t.localDate <= b.today) : null;
  };
  const filed = categories?.filter((c) => c.kind === "variable").map((c) => c.name) ?? [];
  const waiting = lines.filter(lineChanged).length;
  // Payments are found by name. Two that were already saved with one name stay as they are.
  const savedAs = (l: Line) => l.was?.name.trim().toLowerCase();
  const nameTaken = (line: Line) => {
    const name = line.name.trim().toLowerCase();
    return [...form.fixed, ...form.variable].some((l) => l.key !== line.key && !l.removed && l.name.trim().toLowerCase() === name && !(savedAs(line) === name && savedAs(l) === name));
  };
  const toggle = (l: Line) => {
    if (l.removed && nameTaken(l)) return setClash(l.key);
    put({ ...l, removed: !l.removed });
    if (open !== "new" && open?.key === l.key) setOpen(null);
  };
  const put = (line: Line) => { setClash(null); change({ [kind]: lines.some((l) => l.key === line.key) ? lines.map((l) => (l.key === line.key ? line : l)) : [...lines, line] }); };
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
              const payments = l.was && !changed ? paymentsOf(l.was) : null;
              // Until both lists have loaded, nothing is said about payments.
              const tag = l.was && !changed && categories && transactions ? costTag(l.was, payments, b.today, (m) => formatMoneyShort(m, b.currency)) : null;
              const billed = kind === "variable" && payments ? total(payments) : 0;
              return (
                <li key={l.key} className="flex min-h-16 items-center gap-2.5 border-t border-border py-1.5">
                  <button type="button" disabled={l.removed} aria-label={`Edit ${l.name}`} onClick={() => setOpen(l)} className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-2.5 text-left disabled:cursor-default">
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className={`truncate text-small font-semibold ${l.removed ? "text-text2 line-through" : ""}`}>{l.name}</span>
                      <span className={`text-caption ${changed && !l.removed ? "text-warning" : "text-text2"}`}>
                        {l.removed ? (l.was ? "Removed · counts until you save" : "Removed · it was never saved") : !l.was ? "● New · counts once you save" : changed ? <WasLine line={l} was={l.was} money={money} /> : billed > 0 ? <>{l.yearly ? w.yearly : w.meta} <span className="amt">{money(amount)}</span> · <span className="amt">{money(billed)}</span> billed so far</> : `${l.yearly ? w.yearly : w.meta}${dueText(l)}`}
                      </span>
                      {clash === l.key && <span role="alert" className="text-caption text-danger">You already have a cost with this name. Remove or rename that one first.</span>}
                      {l.yearly && !l.removed && <span className="text-caption text-text2"><span className="amt">{money(monthlyShare(amount))}</span> held back each month</span>}
                      {tag && <span className={`tag self-start ${tag.amt ? "amt" : ""}`} style={{ "--tone": tag.tone } as React.CSSProperties}>{tag.text}</span>}
                    </span>
                    <span className={`num amt whitespace-nowrap text-small font-semibold ${l.removed ? "text-text2" : ""}`}>{money(amount)}</span>
                  </button>
                  {/* One button in both states, so keyboard focus stays put after removing. */}
                  <button type="button" className={l.removed ? "btn btn-text" : "round text-text2"} aria-label={`${l.removed ? "Undo removing" : "Remove"} ${l.name}`} onClick={() => toggle(l)}>{l.removed ? "Undo" : <Icon name="close" size={18} />}</button>
                </li>
              );
            })}
          </ul>
        )}
        {open
          ? <CostCard key={open === "new" ? "new" : open.key} line={open === "new" ? null : open} words={w} sign={symbolOf(b.currency)} today={b.today} taken={[...form.fixed, ...form.variable].filter((l) => !l.removed && (open === "new" || l.key !== open.key)).map((l) => l.name.trim().toLowerCase())} short={(m) => formatMoneyShort(m, b.currency)} onCancel={close} onKeep={(edit) => { put(open === "new" ? { key: `new-${added++}`, ...edit } : { ...open, ...edit }); close(); }} />
          : <button ref={opener} type="button" className="btn btn-outline min-h-11! self-start" onClick={() => setOpen("new")}><Icon name="plus" size={18} />Add a {w.one}</button>}
      </fieldset>
      {kind === "fixed" && <p className="text-caption text-text2">These are held back from your money, not added as payments. <Link className="link text-caption!" to="/repeats">See what adds itself</Link></p>}
      <p className="text-caption text-text2">Adding, changing or removing waits for Save in Budget, like every other budget number.{waiting > 0 && <> <Link className="link text-caption!" to="/settings/budget">Review and save</Link></>}</p>
      {lines.some((l) => l.was) && <p className="text-caption text-text2">“Paid” comes from this month's expenses in the category with the same name as the cost.</p>}
    </>
  );
}

type Edit = Pick<Line, "name" | "amount" | "yearly" | "day" | "month">;
function CostCard({ line, words, sign, today, taken, short, onKeep, onCancel }: { line: Line | null; words: (typeof WORDS)[CostKind]; sign: string; today: LocalDate; /** Names in use, in small letters. Payments are found by name, so two costs can't share one. */ taken: string[]; short: (m: number) => string; onKeep: (edit: Edit) => void; onCancel: () => void }) {
  const id = useId();
  const [name, setName] = useState(line?.name ?? "");
  const [amount, setAmount] = useState(line?.amount ?? "");
  const [yearly, setYearly] = useState(line?.yearly ?? false);
  const [day, setDay] = useState(line?.day);
  const [month, setMonth] = useState(line?.month ?? Number(today.slice(5, 7)));
  useLeaveWarning(name !== (line?.name ?? "") || amount !== (line?.amount ?? "") || yearly !== (line?.yearly ?? false) || day !== line?.day || month !== (line?.month ?? Number(today.slice(5, 7))));
  const share = yearly ? parseAmount(amount) : null;
  // A yearly cost needs its date: that is the month it is paid in.
  const dueDay = yearly ? Math.min(day ?? Number(today.slice(8)), daysIn(month)) : day;
  const [wrong, setWrong] = useState<{ name?: string; amount?: string }>({});
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    const w = { name: !name.trim() ? "Give it a name" : taken.includes(name.trim().toLowerCase()) ? "You already have a cost with this name" : undefined, amount: parseAmount(amount) === null ? amountAdvice(amount) : undefined };
    if (w.name || w.amount) setWrong(w);
    else onKeep({ name: name.trim(), amount: amount.trim(), yearly, day: dueDay, month: yearly ? month : undefined });
  };
  return (
    <form onSubmit={onSubmit} noValidate aria-labelledby={id} onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); onCancel(); } }} className={`${panel} border-dashed! border-(--past)!`}>
      <b id={id} className="text-small font-semibold">{line ? `Change ${line.name}` : `New ${words.one}`}</b>
      <div className="grid items-start gap-2.5 sm:grid-cols-2 xl:grid-cols-[1.4fr_1fr_1fr_1.3fr]">
        <label className="label">Name<input autoFocus className="field" maxLength={80} autoComplete="off" aria-invalid={!!wrong.name} value={name} onChange={(e) => { setName(e.target.value); setWrong({}); }} />{wrong.name && <span role="alert" className="text-caption text-danger">{wrong.name}</span>}</label>
        <label className="label">{words.amount} {yearly ? "a year" : "a month"}
          <span className="field flex items-center gap-1"><span aria-hidden="true">{sign}</span><input className="num amt w-full min-w-0 bg-transparent outline-none" inputMode="decimal" autoComplete="off" placeholder="0" aria-invalid={!!wrong.amount} value={amount} onChange={(e) => { setAmount(e.target.value); setWrong({}); }} /></span>
          {wrong.amount && <span role="alert" className="text-caption text-danger">{wrong.amount}</span>}
        </label>
        <label className="label">Repeats<select className="field" value={yearly ? "yearly" : "monthly"} onChange={(e) => setYearly(e.target.value === "yearly")}><option value="monthly">Monthly</option><option value="yearly">Yearly</option></select></label>
        <div className="label" role="group" aria-label="Due on">Due on
          <span className="flex gap-1.5">
            <select className="field min-w-0 flex-1" aria-label="Due day" value={dueDay ?? ""} onChange={(e) => setDay(Number(e.target.value) || undefined)}>
              {!yearly && <option value="">No fixed day</option>}
              {DAYS.slice(0, yearly ? daysIn(month) : 31).map((d) => <option key={d} value={d}>{yearly ? d : nth(d)}</option>)}
            </select>
            {yearly && <select className="field min-w-0 flex-1" aria-label="Due month" value={month} onChange={(e) => setMonth(Number(e.target.value))}>{MONTHS.map((m) => <option key={m} value={m}>{monthDate(m).split(" ")[1]}</option>)}</select>}
          </span>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2"><button type="submit" className="btn min-h-11!"><span className="max-w-[260px] truncate">{share ? <>{line ? "Update" : "Add"} · about <span className="amt">{short(monthlyShare(share))}</span> a month</> : line ? "Update" : name.trim() ? `Add ${name.trim()}` : "Add"}</span></button><button type="button" className="btn btn-text" onClick={onCancel}>Cancel</button></div>
    </form>
  );
}
