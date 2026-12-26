import { useSaveBudget, type BudgetData } from "@financetask/api";
import {
  amountText, budgetOn, changesIn, costNameTaken, errorText, formatMoney, lineChanged, monthlyShare, nth, parseAmount, parseBudget, planAfter, toForm,
  type BudgetForm, type BudgetSettings, type CostKind, type CostLine,
} from "@financetask/core";
import { useState } from "react";
import { View } from "react-native";
import { Button, Card, Choice, Field, T } from "./kit";

const WORDS = {
  fixed: { title: "Fixed costs", one: "fixed cost", hint: "What you pay no matter what. It is held back from your money, not added as payments." },
  variable: { title: "Changing bills", one: "changing bill", hint: "Your best guess for a month. It is held back from your pocket money." },
};
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const daysIn = (month: number) => new Date(Date.UTC(2024, month, 0)).getUTCDate();
const dueText = (l: CostLine) => (!l.day ? "" : l.yearly ? (l.month ? ` · due ${Math.min(l.day, daysIn(l.month))} ${MONTHS[l.month - 1]}` : "") : ` · due ${nth(l.day)}`);
/** A day of the month, nothing for an empty box, or null when it isn't one. */
const dayOf = (text: string): number | undefined | null => (text.trim() === "" ? undefined : /^\d{1,2}$/.test(text.trim()) && +text >= 1 && +text <= 31 ? +text : null);

/** Every budget number. Nothing changes until Save, and the draft outlives this page. */
export function BudgetEditor({ b, draft, setDraft }: { b: BudgetData; draft: BudgetForm | null; setDraft: (f: BudgetForm | null) => void }) {
  const save = useSaveBudget();
  const [open, setOpen] = useState<{ kind: CostKind; line: CostLine | null } | null>(null);
  const [payday, setPayday] = useState<string | null>(null); // while it is being typed
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const form = draft ?? toForm(b.settings), changes = changesIn(form, b.settings);
  const money = (m: number) => formatMoney(m, b.currency);
  const change = (c: Partial<BudgetForm>) => {
    const next = { ...form, ...c };
    // Back to what is saved, with nothing left to undo: no longer a draft.
    setDraft(changesIn(next, b.settings).total === 0 && ![...next.fixed, ...next.variable].some((l) => l.removed) ? null : next);
    setSaved(false); setError(null);
  };
  let next: BudgetSettings | null = null;
  try { next = parseBudget(form); } catch { /* mid-typing: no preview until every number reads */ }
  const plan = next && planAfter(b.plan, next, b.today), known = b.spends.filter((s) => s.localDate <= b.today);
  const was = plan && budgetOn(b.plan, known, plan.startsOn), will = plan && budgetOn(plan.plan, known, plan.startsOn);
  const when = plan?.startsOn === b.today ? "today" : "from tomorrow";

  const put = (kind: CostKind, line: CostLine) => change({ [kind]: form[kind].some((l) => l.key === line.key) ? form[kind].map((l) => (l.key === line.key ? line : l)) : [...form[kind], line] });
  const toggle = (kind: CostKind, l: CostLine) => {
    if (l.removed && costNameTaken(form, l)) return setError(`You already have a cost called “${l.name}”. Remove or rename that one first.`);
    put(kind, { ...l, removed: !l.removed });
  };
  const setMode = (mode: BudgetForm["mode"]) => {
    if (mode === form.mode) return;
    const salary = next?.monthlySalary ?? 0, s = next?.savings, now = !s ? 0 : s.mode === "percent" ? Math.round((salary * s.value) / 100) : s.value;
    change({ mode, savings: mode === "amount" ? amountText(now) : salary > 0 ? String(Math.min(100, Math.round((now / salary) * 10000) / 100)) : "" });
  };
  const submit = async () => {
    setError(null);
    if (payday !== null && !dayOf(payday)) return setError("Salary day: enter a day from 1 to 31.");
    let input: BudgetSettings;
    try { input = parseBudget(form); } catch (e) { return setError(errorText(e, "Check the amounts.")); }
    // Without a salary there is no budget: saving that would wipe it from tomorrow.
    if (input.monthlySalary === 0) return setError("Salary: enter an amount above 0.");
    try { await save.mutateAsync(input); setDraft(null); setPayday(null); setSaved(true); } catch (e) {
      // Only an answer from the server proves nothing was saved.
      setError(`${Number((e as { status?: number }).status) >= 400 ? "Not saved, and nothing changed. " : "Couldn't save. "}${errorText(e, "Check your connection.")} Your edits are still here.`);
    }
  };

  const costs = (kind: CostKind) => (
    <Card className="gap-s2">
      <T font="semibold" accessibilityRole="header">{WORDS[kind].title}</T>
      <T className="text-small text-text2">{WORDS[kind].hint}</T>
      {form[kind].map((l) => open?.line?.key === l.key ? <CostCard key={l.key} form={form} kind={kind} line={l} today={b.today} money={money} onKeep={(x) => { put(kind, x); setOpen(null); }} onCancel={() => setOpen(null)} /> : (
        <View key={l.key} className="min-h-[56px] flex-row items-center gap-s2 border-t border-border py-s1">
          <View className="min-w-0 flex-1">
            <T font="medium" numberOfLines={1} className={`text-small ${l.removed ? "text-text2 line-through" : "text-text"}`}>{l.name}</T>
            <T className={`text-caption ${lineChanged(l) ? "text-warning" : "text-text2"}`}>{l.removed ? "Removed once you save" : `${money(parseAmount(l.amount) ?? 0)} ${l.yearly ? `a year, ${money(monthlyShare(parseAmount(l.amount) ?? 0))} held back a month` : "a month"}${dueText(l)}${!l.was ? " · new" : lineChanged(l) ? " · changed" : ""}`}</T>
          </View>
          {!l.removed && <Button kind="text" label="Edit" accessibilityLabel={`Edit ${l.name}`} disabled={save.isPending} onPress={() => setOpen({ kind, line: l })} />}
          <Button kind="text" label={l.removed ? "Undo" : "Remove"} accessibilityLabel={`${l.removed ? "Undo removing" : "Remove"} ${l.name}`} disabled={save.isPending} onPress={() => toggle(kind, l)} />
        </View>
      ))}
      {open?.kind === kind && !open.line
        ? <CostCard form={form} kind={kind} line={null} today={b.today} money={money} onKeep={(x) => { put(kind, x); setOpen(null); }} onCancel={() => setOpen(null)} />
        : <Button kind="outline" label={`Add a ${WORDS[kind].one}`} disabled={save.isPending} onPress={() => setOpen({ kind, line: null })} />}
    </Card>
  );

  return (
    <>
      <Card className="gap-s3">
        <Field label="Salary each month, after tax" keyboardType="decimal-pad" placeholder="0" editable={!save.isPending} value={form.salary} onChangeText={(salary) => change({ salary })} />
        <Field label="Day it arrives, 1 to 31" keyboardType="number-pad" maxLength={2} editable={!save.isPending} value={payday ?? String(form.payday ?? 1)} onChangeText={(v) => { setPayday(v); const d = dayOf(v); if (d) change({ payday: d }); }} />
        <T className="text-caption text-text2">Your budget still runs from the 1st to the end of each month.</T>
        <T font="medium" className="text-small text-text2">Savings</T>
        <Choice options={[{ value: "percent", label: "% of salary" }, { value: "amount", label: "An amount" }]} value={form.mode} onChange={setMode} />
        <Field label={form.mode === "percent" ? "Savings, % of salary" : "Savings each month"} keyboardType="decimal-pad" placeholder="0" editable={!save.isPending} value={form.savings} onChangeText={(savings) => change({ savings })} />
        <Field label="Emergency fund" keyboardType="decimal-pad" placeholder="0" editable={!save.isPending} value={form.emergency} onChangeText={(emergency) => change({ emergency })} />
      </Card>
      {costs("fixed")}
      {costs("variable")}
      <Card className="gap-s2">
        {was && will && (will.overCommittedBy > 0
          ? <T className="text-danger">{`That is ${money(will.overCommittedBy)} more than your salary.`}</T>
          : <T accessibilityLiveRegion="polite">{was.dailyAllowance === will.dailyAllowance ? `Your daily amount stays ${money(will.dailyAllowance)}.` : `Your daily amount ${when}: ${money(was.dailyAllowance)} → ${money(will.dailyAllowance)}`}</T>)}
        <T className="text-caption text-text2">{plan?.startsOn === b.today ? "Your first budget counts from today." : `Changes count from tomorrow. Today stays ${money(b.dailyAllowance)}.`}</T>
        {error && <T accessibilityRole="alert" className="text-small text-danger">{error}</T>}
        {saved && <T accessibilityLiveRegion="polite" className="text-small text-success">Budget saved.</T>}
        <Button label={save.isPending ? "Saving…" : changes.total > 0 ? `Save ${changes.total} ${changes.total === 1 ? "change" : "changes"}` : "Nothing to save"} busy={save.isPending} disabled={save.isPending || changes.total === 0 || open !== null} onPress={() => void submit()} />
        {open !== null && <T className="text-caption text-text2">Finish the cost you have open first.</T>}
        {draft && <Button kind="text" label="Discard edits" disabled={save.isPending} onPress={() => { setDraft(null); setPayday(null); setOpen(null); setError(null); }} />}
      </Card>
    </>
  );
}

function CostCard({ form, kind, line, today, money, onKeep, onCancel }: { form: BudgetForm; kind: CostKind; line: CostLine | null; today: string; money: (m: number) => string; onKeep: (l: CostLine) => void; onCancel: () => void }) {
  const [key] = useState(() => line?.key ?? `new-${Date.now()}`);
  const [name, setName] = useState(line?.name ?? "");
  const [amount, setAmount] = useState(line?.amount ?? "");
  const [yearly, setYearly] = useState(!!line?.yearly);
  const [day, setDay] = useState(line?.day ? String(line.day) : "");
  const [month, setMonth] = useState(line?.month ?? Number(today.slice(5, 7)));
  const [error, setError] = useState<string | null>(null);
  const share = yearly ? parseAmount(amount) : null;
  const keep = () => {
    const d = dayOf(day), l: CostLine = { ...line, key, name: name.trim(), amount: amount.trim(), yearly };
    if (!l.name) return setError("Give it a name.");
    if (costNameTaken(form, l)) return setError("You already have a cost with this name.");
    if (!parseAmount(amount)) return setError("Enter an amount above 0.");
    if (d === null) return setError("Due day: enter a day from 1 to 31, or leave it empty.");
    // A yearly cost needs its date: that is the month it is paid in.
    onKeep({ ...l, day: yearly ? Math.min(d ?? Number(today.slice(8)), daysIn(month)) : d, month: yearly ? month : undefined });
  };
  return (
    <View className="gap-s3 rounded-md border border-borderStrong p-s3">
      <T font="semibold" className="text-small">{line ? `Change ${line.name}` : `New ${WORDS[kind].one}`}</T>
      <Field label="Name" autoFocus maxLength={80} value={name} onChangeText={setName} />
      <Choice options={[{ value: "month", label: "Every month" }, { value: "year", label: "Once a year" }]} value={yearly ? "year" : "month"} onChange={(v) => setYearly(v === "year")} />
      <Field label={yearly ? "Amount a year" : "Amount a month"} keyboardType="decimal-pad" placeholder="0" value={amount} onChangeText={setAmount} />
      {share ? <T className="text-caption text-text2">{`${money(monthlyShare(share))} is held back each month.`}</T> : null}
      {yearly && <Choice options={MONTHS.map((label, i) => ({ value: String(i + 1), label }))} value={String(month)} onChange={(v) => setMonth(Number(v))} />}
      <Field label={yearly ? "Due day" : "Due day, if it has one"} keyboardType="number-pad" maxLength={2} value={day} onChangeText={setDay} />
      {error && <T accessibilityRole="alert" className="text-small text-danger">{error}</T>}
      <View className="flex-row gap-s2"><Button label={line ? "Update" : "Add"} onPress={keep} /><Button kind="text" label="Cancel" onPress={onCancel} /></View>
    </View>
  );
}
