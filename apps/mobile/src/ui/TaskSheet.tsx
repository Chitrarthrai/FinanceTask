import { useState } from "react";
import { useCategories, useCreateTask, useUpdateTask, type Task, type TaskPatch } from "@financetask/api";
import { addDays, clock, dayTitle, dueParts, errorText, fromLocalDateTime, reminderChoices, toDue, type LocalDate } from "@financetask/core";
import { KeyboardAvoidingView, Modal, Platform, ScrollView, View } from "react-native";
import { isWaiting, saveOrWait } from "../lib/offline";
import { newId } from "../lib/id";
import { useRemindersOn } from "../lib/prefs";
import { turnOnReminders } from "../lib/reminders";
import { pickDate, pickTime } from "../lib/pickDate";
import { Button, Choice, Field, IconButton, T } from "./kit";

const PRIORITIES = [{ value: "low", label: "Low" }, { value: "medium", label: "Medium" }, { value: "high", label: "High" }, { value: "urgent", label: "Urgent" }] as const;
const REPEATS = [{ value: "none", label: "Never" }, { value: "daily", label: "Daily" }, { value: "weekly", label: "Weekly" }, { value: "monthly", label: "Monthly" }, { value: "yearly", label: "Yearly" }] as const;

/** `start`: what a new task begins with. */
export interface TaskStart { title?: string; date?: LocalDate }

/** Add or edit a task. Mount it to open it. */
export function TaskSheet({ editing, start, zone, today, onClose, onDone, onNotDone, onDelete }: { editing?: Task; start?: TaskStart; onNotDone?: (t: Task) => void; zone: string; today: LocalDate; onClose: () => void; onDone?: (t: Task) => void; onDelete?: (t: Task) => void }) {
  const create = useCreateTask();
  const update = useUpdateTask();
  const was = dueParts(editing?.dueAt ?? null, zone);
  const [id] = useState(newId); // the same on every try, so a lost answer can't leave two copies
  const [title, setTitle] = useState(editing?.title ?? start?.title ?? "");
  const [description, setDescription] = useState(editing?.description ?? "");
  const [date, setDate] = useState<LocalDate | "">(editing ? was.date : (start?.date ?? ""));
  const [time, setTime] = useState(was.time);
  const [priority, setPriority] = useState<Task["priority"]>(editing?.priority ?? "medium");
  const [repeat, setRepeat] = useState<Task["repeat"]>(editing?.repeat ?? "none");
  const [status, setStatus] = useState<"todo" | "in_progress">(editing?.status === "in_progress" ? "in_progress" : "todo");
  const [remind, setRemind] = useState(editing?.remindMinutesBefore ?? null);
  const [category, setCategory] = useState(editing?.categoryId ?? "");
  const [tags, setTags] = useState((editing?.tags ?? []).map((t) => `#${t}`).join(" "));
  const categories = useCategories().data ?? [];
  const closed = editing?.status === "done" || editing?.status === "not_done";
  const [tried, setTried] = useState(false);
  const remindersOn = useRemindersOn();
  const [remindError, setRemindError] = useState<string | null>(null);

  const choices = reminderChoices(time !== "");
  // Without a date nothing can remind; without a time only whole days can.
  const reminder = !date || remind === null ? null : choices.some((c) => c.minutes === remind) ? remind : 0;
  const busy = create.isPending || update.isPending;
  const failure = create.error ?? update.error;

  const submit = async () => {
    setTried(true);
    if (!title.trim()) return;
    const list = [...new Set(tags.split(/[\s,]+/).map((t) => t.replace(/^#+/, "").toLowerCase().slice(0, 30)).filter(Boolean))].slice(0, 10);
    const dueAt = date === was.date && time === was.time ? (editing?.dueAt ?? null) : toDue(date, time, zone);
    const every = date ? repeat : "none";
    try {
      if (editing && !isWaiting(editing.id)) {
        const patch: TaskPatch = { title: title.trim(), description, dueAt, priority, repeat: every, remindMinutesBefore: reminder, categoryId: category || null, tags: list };
        // A finished one stays finished: it is opened again from its row.
        if (!closed && status !== editing.status) patch.status = status;
        await update.mutateAsync({ id: editing.id, patch });
      } else {
        const own = editing?.id ?? id, input = { title: title.trim(), description: description.trim() || undefined, status, priority, dueAt, remindMinutesBefore: reminder, repeat: every, categoryId: category || null, tags: list };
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
                <View className="flex-row gap-s2">
                  <View className="flex-[3]"><Button kind="outline" label={dayTitle(date, today)} accessibilityLabel={`Date, ${dayTitle(date, today)}`} disabled={busy} onPress={() => void pickDate(date).then((d) => { if (d) setDate(d); })} /></View>
                  <View className="flex-[2]"><Button kind="outline" label={time ? clock(fromLocalDateTime(date, time, zone), zone) : "Add a time"} disabled={busy} onPress={() => void pickTime(time || "09:00").then((t) => { if (t) setTime(t); })} /></View>
                </View>
              )}
              {date !== "" && time !== "" && <Button kind="text" label="No time" disabled={busy} onPress={() => setTime("")} />}
              {date === "" && <Button kind="text" label="Pick a day" disabled={busy} onPress={() => void pickDate(today).then((d) => { if (d) setDate(d); })} />}
            </View>
            {date !== "" && <View className="gap-s2"><T font="medium" className="text-small text-text2">Reminder</T><Choice options={[{ value: "", label: "None" }, ...choices.map((c) => ({ value: String(c.minutes), label: c.label }))]} value={reminder === null ? "" : String(reminder)} onChange={(v) => setRemind(v === "" ? null : (Number(v) as 0 | 10 | 60 | 1440))} />
              {reminder !== null && !remindersOn && <View className="flex-row items-center gap-s2"><T className="min-w-0 flex-1 text-small text-text2">Reminders are off on this phone, so this one won't come.</T><Button kind="text" label="Turn on" accessibilityLabel="Turn on reminders" onPress={() => void turnOnReminders().then(setRemindError)} /></View>}
              {remindError && <T accessibilityRole="alert" className="text-small text-danger">{remindError}</T>}
            </View>}
            {editing && !closed && <View className="gap-s2"><T font="medium" className="text-small text-text2">Status</T><Choice options={[{ value: "todo", label: "To do" }, { value: "in_progress", label: "In progress" }]} value={status} onChange={setStatus} /></View>}
            <View className="gap-s2"><T font="medium" className="text-small text-text2">Priority</T><Choice options={[...PRIORITIES]} value={priority} onChange={setPriority} /></View>
            {date !== "" && <View className="gap-s2"><T font="medium" className="text-small text-text2">Repeat</T><Choice options={[...REPEATS]} value={repeat} onChange={setRepeat} /></View>}
            {categories.length > 0 && <View className="gap-s2"><T font="medium" className="text-small text-text2">Category</T><ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled"><Choice options={[{ value: "", label: "None" }, ...categories.map((c) => ({ value: c.id, label: c.name }))]} value={category} onChange={setCategory} /></ScrollView></View>}
            <Field label="Tags" placeholder="#bike #insurance" autoCapitalize="none" autoCorrect={false} value={tags} onChangeText={setTags} />
            {failure && <T accessibilityRole="alert" className="text-small text-danger">{`Not saved. ${errorText(failure, "Check your connection and try again.")}`}</T>}
            <Button label={busy ? "Saving…" : editing ? "Save" : "Add task"} busy={busy} disabled={busy} onPress={() => void submit()} />
            {editing && onDone && <Button kind="outline" label="Mark done" disabled={busy} onPress={() => onDone(editing)} />}
            {editing && onNotDone && <Button kind="outline" label="Not done…" disabled={busy} onPress={() => onNotDone(editing)} />}
            {editing && onDelete && <Button kind="danger" label="Delete" disabled={busy} onPress={() => onDelete(editing)} />}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
