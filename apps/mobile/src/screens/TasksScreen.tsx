import { statusOf, useDeleteTask, useTasks, useUpdateTask, type BudgetData, type Task } from "@financetask/api";
import { dueText, errorText, groupTasks } from "@financetask/core";
import { useEffect, useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { Button, Card, Loaded, T } from "../ui/kit";
import { TaskSheet } from "../ui/TaskSheet";

const GROUPS = [["overdue", "Overdue"], ["today", "Today"], ["upcoming", "Upcoming"], ["none", "No date"]] as const;
const TONE = { low: "text-success", medium: "text-text2", high: "text-warning", urgent: "text-danger" };
type Undo = { text: string; run: () => Promise<unknown> };

export function TasksScreen({ b }: { b: BudgetData }) {
  const tasks = useTasks();
  const update = useUpdateTask();
  const remove = useDeleteTask();
  const [open, setOpen] = useState<Task | "new" | null>(null);
  const [undo, setUndo] = useState<Undo | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!undo) return;
    const timer = setTimeout(() => setUndo(null), 10_000);
    return () => clearTimeout(timer);
  }, [undo]);
  const act = async (what: () => Promise<unknown>, failed: string, next: Undo | null) => {
    setOpen(null); setError(null);
    try { await what(); setUndo(next); } catch (e) { setError(`${failed} ${errorText(e, "Try again.")}`); }
  };
  const done = (t: Task) => act(() => update.mutateAsync({ id: t.id, patch: { status: "done" } }), "Couldn't mark it done.", { text: `Done: “${t.title}”`, run: () => update.mutateAsync({ id: t.id, patch: statusOf(t) }) });
  const drop = (t: Task) => act(() => remove.mutateAsync({ id: t.id, deleted: true }), "Couldn't delete it.", { text: `Deleted “${t.title}”`, run: () => remove.mutateAsync({ id: t.id, deleted: false }) });

  return (
    <View className="flex-1">
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 150, gap: 14 }}>
        <View className="flex-row items-center justify-between">
          <T font="display" accessibilityRole="header" className="text-h2 text-text">Tasks</T>
          <Button label="+ New task" onPress={() => setOpen("new")} />
        </View>
        {error && <T accessibilityRole="alert" className="text-small text-danger">{error}</T>}
        <Loaded query={tasks} what="your tasks">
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
                      <T className="text-caption text-text2">{`${dueText(t.dueAt, b.timezone, b.today)}${t.repeat === "none" ? "" : ` · ${t.repeat}`}${t.status === "in_progress" ? " · in progress" : ""}`}</T>
                    </Pressable>
                    <T font="semibold" className={`text-caption ${TONE[t.priority]}`}>{t.priority.toUpperCase()}</T>
                  </View>
                ))}
              </Card>
            ));
          }}
        </Loaded>
      </ScrollView>
      {undo && (
        <View accessibilityLiveRegion="polite" className="absolute inset-x-4 bottom-[104px] flex-row items-center justify-between gap-s2 rounded-lg border border-border bg-surface2 pl-s4">
          <T numberOfLines={1} className="flex-1 text-small text-text">{undo.text}</T>
          <Button kind="text" label="Undo" disabled={update.isPending || remove.isPending} onPress={() => void act(undo.run, "Couldn't undo it.", null)} />
        </View>
      )}
      {open && <TaskSheet key={open === "new" ? "new" : open.id} editing={open === "new" ? undefined : open} zone={b.timezone} today={b.today} onClose={() => setOpen(null)} onDone={(t) => void done(t)} onDelete={(t) => void drop(t)} />}
    </View>
  );
}
