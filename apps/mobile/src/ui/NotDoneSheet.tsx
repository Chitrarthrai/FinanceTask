import { useNotDone, type Task } from "@financetask/api";
import { addDays, dueParts, errorText, toDue, weekdayDate, type LocalDate } from "@financetask/core";
import { useState } from "react";
import { View } from "react-native";
import { pickDate } from "../lib/pickDate";
import { Button, Choice, Field, T } from "./kit";
import { Sheet } from "./Sheet";

const REASONS = ["No time", "Blocked", "Changed plans", "Other"];
/** Asks why, and offers another day. Nothing is changed until it is saved. */
export function NotDoneSheet({ task, zone, today, onClose }: { task: Task; zone: string; today: LocalDate; onClose: () => void }) {
  const save = useNotDone();
  const { date: due, time } = dueParts(task.dueAt, zone), tomorrow = addDays(today, 1);
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [date, setDate] = useState<LocalDate | null>(due && due > today ? addDays(due, 1) : tomorrow);
  const [tried, setTried] = useState(false);
  const repeats = task.repeat !== "none", text = note.trim();
  const missing = !reason ? "Pick a reason." : reason === "Other" && !text ? "Say what the reason was." : null;
  const submit = async () => {
    setTried(true);
    if (missing) return;
    try { await save.mutateAsync({ task, reason: reason === "Other" ? text : text ? `${reason}: ${text}` : reason, newDue: date && !repeats ? toDue(date, time, zone) : null }); onClose(); } catch { /* shown below */ }
  };
  return (
    <Sheet title="Why wasn't it done?" busy={save.isPending} onClose={onClose}>
      <T className="text-small text-text2">{`“${task.title}”${due ? ` ${due < today ? "was" : "is"} due ${weekdayDate(due)}` : ""}. A reason is needed.`}</T>
      <Choice options={REASONS.map((r) => ({ value: r, label: r }))} value={reason} onChange={setReason} />
      <Field label={reason === "Other" ? "What happened?" : "Note (optional)"} maxLength={200} value={note} onChangeText={setNote} />
      {repeats ? <T className="text-small text-text2">{`It repeats ${task.repeat}, so the next one is added by itself.`}</T> : (
        <View className="gap-s2">
          <T font="medium" className="text-small text-text2">Try again on</T>
          <Choice options={[{ value: tomorrow, label: "Tomorrow" }, ...(date && date !== tomorrow ? [{ value: date, label: weekdayDate(date) }] : []), { value: "", label: "Don't reschedule" }]} value={date ?? ""} onChange={(v) => setDate(v || null)} />
          <Button kind="text" label="Pick another day" onPress={() => void pickDate(date ?? tomorrow, undefined, today).then((d) => { if (d) setDate(d); })} />
        </View>
      )}
      {tried && missing && <T accessibilityRole="alert" className="text-small text-danger">{missing}</T>}
      {save.error && <T accessibilityRole="alert" className="text-small text-danger">{`Not saved. ${errorText(save.error, "Try again.")}`}</T>}
      <Button label={save.isPending ? "Saving…" : date && !repeats ? "Save & reschedule" : "Save"} busy={save.isPending} disabled={save.isPending} onPress={() => void submit()} />
    </Sheet>
  );
}
