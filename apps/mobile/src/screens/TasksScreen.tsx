import { statusOf, useDeleteTask, useTasks, useUpdateTask, type BudgetData, type Task } from "@financetask/api";
import { dueText, errorText, groupTasks } from "@financetask/core";
import { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { finishWaiting, isWaiting, putAside, takeBack, useOffline } from "../lib/offline";
import { Button, Card, Choice, Loaded, T } from "../ui/kit";
import { NotesPart } from "../ui/NotesPart";
import { UndoBar, useUndoBar } from "../ui/UndoBar";
import { LeftToday } from "../ui/LeftToday";
import { NotDoneSheet } from "../ui/NotDoneSheet";
import { Swipe } from "../ui/Swipe";
import { TaskCalendar } from "../ui/TaskCalendar";
import { TaskSheet, type TaskStart } from "../ui/TaskSheet";

const GROUPS = [["overdue", "Overdue"], ["today", "Today"], ["upcoming", "Upcoming"], ["none", "No date"]] as const;
const TONE = { low: "text-success", medium: "text-text2", high: "text-warning", urgent: "text-danger" };

const COLUMNS = [["todo", "To do"], ["in_progress", "In progress"], ["done", "Done"], ["not_done", "Not done"]] as const;
type Part = "list" | "board" | "calendar" | "notes";

/** `first`: where the + button or a search sent you. */
export function TasksScreen({ b, first }: { b: BudgetData; first?: { part?: Part; add?: TaskStart; newNote?: boolean } }) {
  const tasks = useTasks();
  const update = useUpdateTask();
  const remove = useDeleteTask();
  const [open, setOpen] = useState<Task | "new" | null>(first?.add ? "new" : null);
  const [start, setStart] = useState<TaskStart | undefined>(first?.add);
  const [notDone, setNotDone] = useState<Task | null>(null);
  const [column, setColumn] = useState<Task["status"]>("todo");
  const undo = useUndoBar();
  const [part, setPart] = useState<Part>(first?.part ?? "list");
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

  const reopen = (t: Task) => act(() => update.mutateAsync({ id: t.id, patch: { status: "todo" } }), "Couldn't open it again.", `To do again: “${t.title}”`, () => update.mutateAsync({ id: t.id, patch: statusOf(t) }));
  const add = (with_?: TaskStart) => { setStart(with_); setOpen("new"); };
  const isOpen = (t: Task) => t.status === "todo" || t.status === "in_progress";
  const row = (t: Task) => {
    const line = (
      <View className="min-h-[58px] flex-row items-center gap-s2 border-t border-border">
        <Pressable accessibilityRole="button" accessibilityLabel={isOpen(t) ? `Mark ${t.title} done` : `Open ${t.title} again`} disabled={update.isPending} onPress={() => void (isOpen(t) ? done(t) : reopen(t))} className="h-[44px] w-[44px] items-center justify-center disabled:opacity-50">
          <View className={`h-5 w-5 items-center justify-center rounded-sm border-2 border-borderStrong ${t.status === "done" ? "bg-success/40" : ""}`}>{t.status === "done" && <T className="text-[11px]">✓</T>}</View>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={`Edit ${t.title}`} onPress={() => setOpen(t)} className="min-w-0 flex-1 py-s2">
          <T font="medium" className={`text-small ${isOpen(t) ? "text-text" : "text-text2 line-through"}`} numberOfLines={2}>{t.title}</T>
          <T className="text-caption text-text2">{[t.status === "not_done" ? t.notDoneReason : t.status === "done" ? "Done" : dueText(t.dueAt, b.timezone, b.today), t.repeat !== "none" && t.repeat, t.status === "in_progress" && "in progress", isOpen(t) && t.remindMinutesBefore !== null && "reminder", ...t.tags.map((x) => `#${x}`), unsent.some((w) => w.id === t.id) && "Not sent yet"].filter(Boolean).join(" · ")}</T>
        </Pressable>
        <T font="semibold" className={`text-caption ${TONE[t.priority]}`}>{t.priority.toUpperCase()}</T>
      </View>
    );
    return isOpen(t) ? <Swipe key={t.id} to="right" label="Done" tone="bg-success/25" onSwipe={() => void done(t)}>{line}</Swipe> : <View key={t.id}>{line}</View>;
  };

  return (
    <View className="flex-1">
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingBottom: 150, gap: 14 }}>
        <LeftToday b={b} />
        <View className="flex-row items-center justify-between">
          <T font="display" accessibilityRole="header" className="text-h2 text-text">{part === "notes" ? "Notes" : "Tasks"}</T>
          {part !== "notes" && <Button label="+ New task" onPress={() => add()} />}
        </View>
        <Choice line options={[{ value: "list", label: "List" }, { value: "board", label: "Board" }, { value: "calendar", label: "Calendar" }, { value: "notes", label: "Notes" }]} value={part} onChange={setPart} />
        {error && <T accessibilityRole="alert" className="text-small text-danger">{error}</T>}
        {part === "notes" ? <NotesPart zone={b.timezone} today={b.today} onUndo={undo.offer} startNew={first?.newNote} /> : part === "calendar" ? <TaskCalendar zone={b.timezone} today={b.today} row={row} onAdd={(date) => add({ date })} /> : <Loaded query={tasks} what="your tasks">
          {(all) => {
            if (part === "board") {
              const inColumn = all.filter((t) => t.status === column);
              return (
                <>
                  <Choice line options={COLUMNS.map(([value, name]) => ({ value, label: `${name} · ${all.filter((t) => t.status === value).length}` }))} value={column} onChange={setColumn} />
                  <Card className="py-s3">
                    {inColumn.length === 0 ? <T className="text-small text-text2">Nothing here.</T> : <View className="overflow-hidden"><View className="-mt-px">{inColumn.map(row)}</View></View>}
                    {(column === "done" || column === "not_done") && <T className="pt-s2 text-caption text-text2">Only the last 30 days are listed.</T>}
                  </Card>
                  <T className="text-caption text-text2">Open a task to move it to another column.</T>
                </>
              );
            }
            const list = all.filter(isOpen);
            if (list.length === 0) return <Card className="gap-s2"><T font="semibold">{all.length === 0 ? "No tasks yet" : "Nothing left to do"}</T><T className="text-small text-text2">{all.length === 0 ? "Write down the next thing you have to do." : "Everything on your list is finished."}</T></Card>;
            const groups = groupTasks(list, b.timezone, b.today);
            return GROUPS.map(([key, name]) => groups[key].length > 0 && (
              <Card key={key} className="py-s3">
                <T font="semibold" accessibilityRole="header" className={`pb-s2 text-small ${key === "overdue" ? "text-danger" : "text-text2"}`}>{`${name} · ${groups[key].length}`}</T>
                {groups[key].map(row)}
              </Card>
            ));
          }}
        </Loaded>}
      </ScrollView>
      <UndoBar undo={undo} />
      {open && <TaskSheet key={open === "new" ? "new" : open.id} start={start} editing={open === "new" ? undefined : open} zone={b.timezone} today={b.today} onClose={() => setOpen(null)} onDone={open !== "new" && isOpen(open) ? (t) => void done(t) : undefined} onNotDone={open !== "new" && isOpen(open) && !isWaiting(open.id) ? (t) => { setOpen(null); setNotDone(t); } : undefined} onDelete={(t) => void drop(t)} />}
      {notDone && <NotDoneSheet task={notDone} zone={b.timezone} today={b.today} onClose={() => setNotDone(null)} />}
    </View>
  );
}
