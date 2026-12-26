import { useState } from "react";
import { useCreateTask, useUpdateTask, type Task, type TaskPatch } from "@financetask/api";
import { addDays, dayTitle, dueParts, errorText, toDue, type LocalDate } from "@financetask/core";
import { KeyboardAvoidingView, Modal, Platform, ScrollView, View } from "react-native";
import { isWaiting, saveOrWait } from "../lib/offline";
import { newId } from "../lib/id";
import { Button, Choice, Field, IconButton, T } from "./kit";

const TIME = /^([01]?\d|2[0-3]):([0-5]\d)$/;
const PRIORITIES = [{ value: "low", label: "Low" }, { value: "medium", label: "Medium" }, { value: "high", label: "High" }, { value: "urgent", label: "Urgent" }] as const;
const REPEATS = [{ value: "none", label: "Never" }, { value: "daily", label: "Daily" }, { value: "weekly", label: "Weekly" }, { value: "monthly", label: "Monthly" }, { value: "yearly", label: "Yearly" }] as const;

/** Add or edit a task. Mount it to open it. */
export function TaskSheet({ editing, zone, today, onClose, onDone, onDelete }: { editing?: Task; zone: string; today: LocalDate; onClose: () => void; onDone?: (t: Task) => void; onDelete?: (t: Task) => void }) {
  const create = useCreateTask();
  const update = useUpdateTask();
  const was = dueParts(editing?.dueAt ?? null, zone);
  const [id] = useState(newId); // the same on every try, so a lost answer can't leave two copies
  const [title, setTitle] = useState(editing?.title ?? "");
  const [description, setDescription] = useState(editing?.description ?? "");
  const [date, setDate] = useState<LocalDate | "">(was.date);
  const [time, setTime] = useState(was.time);
  const [priority, setPriority] = useState<Task["priority"]>(editing?.priority ?? "medium");
  const [repeat, setRepeat] = useState<Task["repeat"]>(editing?.repeat ?? "none");
  const [tried, setTried] = useState(false);

  const clock = TIME.exec(time.trim());
  const wrongTime = date !== "" && time.trim() !== "" && !clock;
  const busy = create.isPending || update.isPending;
  const failure = create.error ?? update.error;

  const submit = async () => {
    setTried(true);
    if (!title.trim() || wrongTime) return;
    const at = clock ? `${clock[1].padStart(2, "0")}:${clock[2]}` : "";
    const dueAt = date === was.date && at === was.time ? (editing?.dueAt ?? null) : toDue(date, at, zone);
    const every = date ? repeat : "none";
    try {
      if (editing && !isWaiting(editing.id)) {
        const patch: TaskPatch = { title: title.trim(), description, dueAt, priority, repeat: every };
        // Without a date nothing can remind; without a time only whole days can.
        const remind = editing.remindMinutesBefore;
        if (remind !== null && !date) patch.remindMinutesBefore = null;
        else if (remind !== null && !at && remind !== 1440) patch.remindMinutesBefore = 0;
        await update.mutateAsync({ id: editing.id, patch });
      } else {
        const own = editing?.id ?? id, input = { title: title.trim(), description: description.trim() || undefined, status: editing?.status ?? ("todo" as const), priority, dueAt, remindMinutesBefore: null, repeat: every, categoryId: null, tags: [] };
        await saveOrWait({ kind: "task", id: own, input }, () => create.mutateAsync({ id: own, input }));
      }
      onClose();
    } catch {
      // shown below; the form keeps what was typed
    }
  };

  return (
    <Modal transparent animationType="slide" onRequestClose={() => { if (!busy) onClose(); }}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} className="flex-1 justify-end bg-black/50">
        <View accessibilityViewIsModal className="max-h-[92%] rounded-t-lg border border-border bg-surface1">
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, paddingBottom: 36, gap: 16 }}>
            <View className="flex-row items-center justify-between">
              <T font="semibold" accessibilityRole="header">{editing ? "Edit task" : "New task"}</T>
              <IconButton icon="close" label="Close" disabled={busy} onPress={onClose} />
            </View>
            <Field label="Title" autoFocus={!editing} maxLength={200} value={title} onChangeText={setTitle} error={tried && !title.trim() ? "Give it a title" : null} />
            <Field label="Description" placeholder="Optional" multiline maxLength={2000} value={description} onChangeText={setDescription} />
            <View className="gap-s2">
              <T font="medium" className="text-small text-text2">Due date</T>
              <Choice options={[{ value: "", label: "No date" }, { value: today, label: "Today" }, { value: addDays(today, 1), label: "Tomorrow" }]} value={date} onChange={setDate} />
              {date !== "" && (
                <View className="flex-row items-center justify-between rounded-md border border-borderStrong">
                  <IconButton icon="back" label="One day earlier" onPress={() => setDate(addDays(date, -1))} />
                  <T font="medium" accessibilityLiveRegion="polite">{dayTitle(date, today)}</T>
                  <IconButton icon="next" label="One day later" onPress={() => setDate(addDays(date, 1))} />
                </View>
              )}
            </View>
            {date !== "" && <Field label="Time, if any" placeholder="18:30" keyboardType="numbers-and-punctuation" maxLength={5} value={time} onChangeText={setTime} error={tried && wrongTime ? "Write it like 18:30, or leave it empty" : null} />}
            <View className="gap-s2"><T font="medium" className="text-small text-text2">Priority</T><Choice options={[...PRIORITIES]} value={priority} onChange={setPriority} /></View>
            {date !== "" && <View className="gap-s2"><T font="medium" className="text-small text-text2">Repeat</T><Choice options={[...REPEATS]} value={repeat} onChange={setRepeat} /></View>}
            {failure && <T accessibilityRole="alert" className="text-small text-danger">{`Not saved. ${errorText(failure, "Check your connection and try again.")}`}</T>}
            <Button label={busy ? "Saving…" : editing ? "Save" : "Add task"} busy={busy} disabled={busy} onPress={() => void submit()} />
            {editing && onDone && <Button kind="outline" label="Mark done" disabled={busy} onPress={() => onDone(editing)} />}
            {editing && onDelete && <Button kind="danger" label="Delete" disabled={busy} onPress={() => onDelete(editing)} />}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
