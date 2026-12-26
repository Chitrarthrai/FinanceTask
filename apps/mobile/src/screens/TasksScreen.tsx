import { statusOf, useDeleteTask, useTasks, useUpdateTask, type BudgetData, type Task } from "@financetask/api";
import { dueText, errorText, groupTasks } from "@financetask/core";
import { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { finishWaiting, isWaiting, putAside, takeBack, useOffline } from "../lib/offline";
import { Button, Card, Choice, Loaded, T } from "../ui/kit";
import { NotesPart } from "../ui/NotesPart";
import { UndoBar, useUndoBar } from "../ui/UndoBar";
import { TaskSheet } from "../ui/TaskSheet";

const GROUPS = [["overdue", "Overdue"], ["today", "Today"], ["upcoming", "Upcoming"], ["none", "No date"]] as const;
const TONE = { low: "text-success", medium: "text-text2", high: "text-warning", urgent: "text-danger" };

export function TasksScreen({ b }: { b: BudgetData }) {
  const tasks = useTasks();
  const update = useUpdateTask();
  const remove = useDeleteTask();
  const [open, setOpen] = useState<Task | "new" | null>(null);
  const undo = useUndoBar();
  const [part, setPart] = useState<"tasks" | "notes">("tasks");
  const [error, setError] = useState<string | null>(null);

  const act = async (what: () => Promise<unknown>, failed: string, text: string, back: () => Promise<unknown>) => {
    setOpen(null); setError(null);
    try { await what(); undo.offer(text, back); } catch (e) { setError(`${failed} ${errorText(e, "Try again.")}`); }
  };
  const unsent = useOffline().waiting;
  const done = (t: Task) => (isWaiting(t.id) ? act(async () => finishWaiting(t.id, "done"), "Couldn't mark it done.", `Done: “${t.title}”`, async () => finishWaiting(t.id, t.status)) : act(() => update.mutateAsync({ id: t.id, patch: { status: "done" } }), "Couldn't mark it done.", `Done: “${t.title}”`, () => update.mutateAsync({ id: t.id, patch: statusOf(t) })));
  const drop = (t: Task) => {
    const was = isWaiting(t.id) ? takeBack(t.id) : undefined;
    return was ? act(async () => undefined, "", `Deleted “${t.title}”`, async () => putAside(was)) : act(() => remove.mutateAsync({ id: t.id, deleted: true }), "Couldn't delete it.", `Deleted “${t.title}”`, () => remove.mutateAsync({ id: t.id, deleted: false }));
  };

  return (
    <View className="flex-1">
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingBottom: 150, gap: 14 }}>
        <View className="flex-row items-center justify-between">
          <T font="display" accessibilityRole="header" className="text-h2 text-text">{part === "tasks" ? "Tasks" : "Notes"}</T>
          {part === "tasks" && <Button label="+ New task" onPress={() => setOpen("new")} />}
        </View>
        <Choice options={[{ value: "tasks", label: "To do" }, { value: "notes", label: "Notes" }]} value={part} onChange={setPart} />
        {error && <T accessibilityRole="alert" className="text-small text-danger">{error}</T>}
        {part === "notes" ? <NotesPart zone={b.timezone} today={b.today} onUndo={undo.offer} /> : <Loaded query={tasks} what="your tasks">
          {(all) => {
            const list = all.filter((t) => t.status === "todo" || t.status === "in_progress");
            if (list.length === 0) return <Card className="gap-s2"><T font="semibold">{all.length === 0 ? "No tasks yet" : "Nothing left to do"}</T><T className="text-small text-text2">{all.length === 0 ? "Write down the next thing you have to do." : "Everything on your list is finished."}</T></Card>;
            const groups = groupTasks(list, b.timezone, b.today);
            return GROUPS.map(([key, name]) => groups[key].length > 0 && (
              <Card key={key} className="py-s3">
                <T font="semibold" accessibilityRole="header" className={`pb-s2 text-small ${key === "overdue" ? "text-danger" : "text-text2"}`}>{`${name} · ${groups[key].length}`}</T>
                {groups[key].map((t) => (
                  <View key={t.id} className="min-h-[58px] flex-row items-center gap-s2 border-t border-border">
                    <Pressable accessibilityRole="button" accessibilityLabel={`Mark ${t.title} done`} disabled={update.isPending} onPress={() => void done(t)} className="h-[44px] w-[44px] items-center justify-center disabled:opacity-50">
                      <View className="h-5 w-5 rounded-sm border-2 border-borderStrong" />
                    </Pressable>
                    <Pressable accessibilityRole="button" accessibilityLabel={`Edit ${t.title}`} onPress={() => setOpen(t)} className="min-w-0 flex-1 py-s2">
                      <T font="medium" className="text-small text-text" numberOfLines={2}>{t.title}</T>
                      <T className="text-caption text-text2">{`${dueText(t.dueAt, b.timezone, b.today)}${t.repeat === "none" ? "" : ` · ${t.repeat}`}${t.status === "in_progress" ? " · in progress" : ""}${unsent.some((w) => w.id === t.id) ? " · Not sent yet" : ""}`}</T>
                    </Pressable>
                    <T font="semibold" className={`text-caption ${TONE[t.priority]}`}>{t.priority.toUpperCase()}</T>
                  </View>
                ))}
              </Card>
            ));
          }}
        </Loaded>}
      </ScrollView>
      <UndoBar undo={undo} />
      {open && <TaskSheet key={open === "new" ? "new" : open.id} editing={open === "new" ? undefined : open} zone={b.timezone} today={b.today} onClose={() => setOpen(null)} onDone={(t) => void done(t)} onDelete={(t) => void drop(t)} />}
    </View>
  );
}
