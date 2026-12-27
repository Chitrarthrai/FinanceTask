import { useCategories, useChangeRepeat, useRepeats, type BudgetData, type Repeat, type RepeatChange } from "@financetask/api";
import { addDays, amountAdvice, errorText, EVERY, formatMoney, fromMinor, howOften, nearDate, nextOccurrence, parseAmount, type Frequency, type LocalDate } from "@financetask/core";
import { useState } from "react";
import { View } from "react-native";
import { pickDate } from "../lib/pickDate";
import { Bead } from "./Bead";
import { Button, Card, Choice, Field, Loaded, T } from "./kit";
import { Sheet } from "./Sheet";
import { useCategoryColor } from "./theme";

const every = (r: Repeat): Frequency => (r.frequency === "none" ? "monthly" : r.frequency);
/** From tomorrow on, so nothing that was missed is added after all. */
const after = (r: Pick<Repeat, "anchorDate">, frequency: Frequency, today: LocalDate) => nextOccurrence({ frequency, anchorDate: r.anchorDate }, today);

/** Everything that adds itself: change, pause or stop it. */
export function RepeatsPart({ b, onUndo }: { b: BudgetData; onUndo: (text: string, run: () => Promise<unknown>) => void }) {
  const repeats = useRepeats(), categories = useCategories().data, change = useChangeRepeat(), color = useCategoryColor();
  const [open, setOpen] = useState<{ r: Repeat; stopping: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const money = (m: number) => formatMoney(m, b.currency);
  const act = async (r: Repeat, to: RepeatChange | null, said: string) => {
    setError(null);
    try {
      await change.mutateAsync({ repeat: r, change: to, today: b.today });
      setOpen(null);
      onUndo(said, () => change.mutateAsync({ repeat: r, change: {}, today: b.today }));
    } catch (e) { setError(`${to === null ? "It still repeats" : "Nothing changed"}. ${errorText(e, "Try again.")}`); }
  };
  const pause = (r: Repeat) => (r.active ? act(r, { active: false }, `Paused “${r.title}”`) : act(r, { active: true, nextDate: after(r, every(r), b.today) }, `“${r.title}” repeats again`));
  return (
    <Loaded query={repeats} what="what repeats">
      {(all) => all.length === 0 ? <T className="py-s6 text-center text-text2">Nothing repeats yet. When you add something, choose Repeat to have it added for you.</T> : (
        <Card className="gap-s2">
          {[...all].sort((x, y) => Number(y.active) - Number(x.active) || x.nextDate.localeCompare(y.nextDate) || x.title.localeCompare(y.title)).map((r) => (
            <View key={r.id} className="border-b border-border pb-s1">
              <View accessible className="min-h-[52px] flex-row items-center gap-s3">
                <Bead size={26} color={color(categories?.find((c) => c.id === r.categoryId)?.color ?? null)} />
                <View className="min-w-0 flex-1">
                  <T font="semibold" className="text-small">{r.title}</T>
                  <T className={`text-caption ${r.active ? "text-text2" : "text-warning"}`}>{`${howOften(every(r), r.anchorDate)} · ${r.active ? `next ${nearDate(r.nextDate, b.today)}` : "paused"}`}</T>
                </View>
                <T font="number" className={`text-small ${r.type === "income" ? "text-success" : ""}`}>{`${r.type === "income" ? "+" : ""}${money(r.amount)}`}</T>
              </View>
              <View className="flex-row justify-end">
                <Button kind="text" label="Change" accessibilityLabel={`Change ${r.title}`} onPress={() => { setError(null); setOpen({ r, stopping: false }); }} />
                <Button kind="text" label={r.active ? "Pause" : "Resume"} accessibilityLabel={`${r.active ? "Pause" : "Resume"} ${r.title}`} disabled={change.isPending} onPress={() => void pause(r)} />
                <Button kind="text" label="Stop" accessibilityLabel={`Stop ${r.title}`} onPress={() => { setError(null); setOpen({ r, stopping: true }); }} />
              </View>
            </View>
          ))}
          {error && !open && <T accessibilityRole="alert" className="text-small text-danger">{error}</T>}
          <T className="text-caption text-text2">These add themselves on their day. Rent and bills in your budget are only held back, so they aren't here unless you made them repeat.</T>
          {open && <ChangeSheet key={`${open.r.id}${open.stopping}`} {...open} b={b} busy={change.isPending} error={error} onClose={() => { setError(null); setOpen(null); }} onSave={(to, said) => void act(open.r, to, said)} />}
        </Card>
      )}
    </Loaded>
  );
}

function ChangeSheet({ r, stopping, b, busy, error, onClose, onSave }: { r: Repeat; stopping: boolean; b: BudgetData; busy: boolean; error: string | null; onClose: () => void; onSave: (to: RepeatChange | null, said: string) => void }) {
  const [amount, setAmount] = useState(fromMinor(r.amount).toFixed(2));
  const [frequency, setFrequency] = useState(every(r));
  const [picked, setPicked] = useState<LocalDate | null>(null);
  const minor = parseAmount(amount);
  // A day that wasn't touched keeps its start, so one on the 31st stays on the 31st after a short month.
  const anchor = picked ?? r.anchorDate, next = picked ?? (r.active && frequency === r.frequency && r.nextDate > b.today ? r.nextDate : after({ anchorDate: anchor }, frequency, b.today));
  const changed = minor !== r.amount || frequency !== r.frequency || picked !== null;
  if (stopping) return (
    <Sheet title={`Stop repeating ${r.title}?`} busy={busy} onClose={onClose}>
      <T className="text-small text-text2">It won't add anything more. What it already added stays. To skip it for a while instead, pause it.</T>
      {error && <T accessibilityRole="alert" className="text-small text-danger">{error}</T>}
      <Button kind="danger" label={busy ? "Saving…" : "Stop repeating"} disabled={busy} onPress={() => onSave(null, `“${r.title}” stopped repeating`)} />
      <Button kind="outline" label="Keep it" disabled={busy} onPress={onClose} />
    </Sheet>
  );
  return (
    <Sheet title={`Change ${r.title}`} busy={busy} onClose={onClose}>
      <Field label="Amount" keyboardType="decimal-pad" value={amount} onChangeText={setAmount} error={minor === null ? amountAdvice(amount) : null} />
      <Choice options={(Object.keys(EVERY) as Frequency[]).map((value) => ({ value, label: EVERY[value] }))} value={frequency} onChange={setFrequency} />
      <Button kind="outline" label={`Next one: ${nearDate(next, b.today)}`} onPress={() => void pickDate(next, undefined, addDays(b.today, 1)).then((d) => { if (d) setPicked(d); })} />
      <T className="text-caption text-text2">Only future ones change. What it already added stays as it is, and so does your budget.</T>
      {error && <T accessibilityRole="alert" className="text-small text-danger">{error}</T>}
      <Button label={busy ? "Saving…" : "Save change"} busy={busy} disabled={busy || !changed || minor === null || next <= b.today} onPress={() => onSave({ amount: minor!, frequency, anchorDate: anchor, nextDate: next }, `Changed “${r.title}”`)} />
    </Sheet>
  );
}
