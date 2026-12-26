import { useBudget, useDeleteTask, useNotDone, useProfile, useTasks, useTasksDue, useUpdateTask, type Task } from "@financetask/api";
import { calendarDays, errorText, fromLocalDateTime, matchesDue, toLocalDate, weekdayDate, type DueFilter } from "@financetask/core";
import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { useTaskEdits } from "../lib/taskEdits";
import { useUndo } from "../lib/undo";
import { useOnline } from "../lib/useOnline";
import { useWide } from "../lib/useWide";
import { DemoBanner } from "../ui/Demo";
import { Icon } from "../ui/Icon";
import { Notice } from "../ui/Notice";
import { PickSelect } from "../ui/Pick";
import { Shell } from "../ui/Shell";
import { Empty, LoadFailed, LoadingRows } from "../ui/States";
import { TransactionPanel } from "../ui/TransactionPanel";
import { Board } from "./tasks/Board";
import { Calendar } from "./tasks/Calendar";
import { List } from "./tasks/List";
import { NotDone } from "./tasks/NotDone";
import { TaskPanel, type TaskDraft } from "./tasks/Panel";
import { COLUMNS, PRIORITIES, PRIORITY_NAME, type Actions, type Status } from "./tasks/parts";

const VIEWS = [["board", "Board"], ["list", "List"], ["calendar", "Calendar"]] as const;
const DUE: Record<Exclude<DueFilter, "">, string> = { overdue: "Overdue", today: "Today", week: "Next 7 days", none: "No date" };
const focusTask = (id: string) => requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-task="${id}"] button:last-of-type, button[data-task="${id}"]`)?.focus());

export function Tasks() {
  const wide = useWide();
  const online = useOnline();
  const b = useBudget().data;
  const profile = useProfile().data;
  const timeZone = profile?.timezone ?? b?.timezone ?? "Asia/Kolkata";
  const zone = { timeZone, today: toLocalDate(new Date(), timeZone) };
  const [params, setParams] = useSearchParams();
  const asked = params.get("view");
  const view = VIEWS.find(([v]) => v === asked)?.[0] ?? (wide ? "board" : "list");
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(params.get("month") ?? "") ? params.get("month")! : zone.today.slice(0, 7);
  const days = calendarDays(month);
  const range = view === "calendar" ? { from: fromLocalDateTime(days[0], "00:00", timeZone), to: fromLocalDateTime(days.at(-1)!, "23:59", timeZone) } : null;
  const everything = useTasks();
  const page = useTasksDue(range);
  const query = view === "calendar" ? page : everything;
  const update = useUpdateTask();
  const notDone = useNotDone();
  const remove = useDeleteTask();
  const undo = useUndo();
  const { shown, flush, failed } = useTaskEdits();

  const [panel, setPanel] = useState<{ task: Task } | { draft: TaskDraft; n: number } | null>(null);
  const [asking, setAsking] = useState<Task | null>(null);
  const [spending, setSpending] = useState(false); // the phone's + button adds a transaction, as on every page
  const [search, setSearch] = useState("");
  const [priority, setPriority] = useState("");
  const [due, setDue] = useState<DueFilter>("");
  const [error, setError] = useState<string | null>(null);

  const all = useMemo(() => (query.data ?? []).map(shown), [query.data, shown]);
  const q = search.trim().toLowerCase();
  const bySearch = (t: Task) => !q || [t.title, t.description, ...t.tags.map((x) => `#${x}`)].some((s) => s?.toLowerCase().includes(q));
  const tasks = all.filter((t) => bySearch(t) && (!priority || t.priority === priority) && matchesDue(t.dueAt, due, timeZone, zone.today));
  const filtered = Boolean(q || priority || due);
  const hidden = filtered && tasks.length === 0 ? all.filter(bySearch) : [];
  const clear = () => { setSearch(""); setPriority(""); setDue(""); };

  // Home and the command bar arrive with a task to open, or one to add.
  const { state, pathname, search: at } = useLocation();
  const navigate = useNavigate();
  const asks = state as { openTask?: string; newTask?: TaskDraft } | null;
  const wanted = asks?.openTask ? all.find((t) => t.id === asks.openTask) : undefined;
  useEffect(() => {
    if (!asks?.newTask && !wanted) return;
    setPanel(wanted ? { task: wanted } : { draft: asks!.newTask!, n: Date.now() });
    navigate(pathname + at, { replace: true, state: null });
  }, [asks, wanted, navigate, pathname, at]);

  const open = (task: Task) => { flush(); setPanel({ task }); };
  const add = (draft: TaskDraft = {}) => { flush(); setPanel({ draft, n: Date.now() }); };
  const close = () => { if (panel && "task" in panel) focusTask(panel.task.id); setPanel(null); };
  const go = (next: { view?: string; month?: string }) => { const p = new URLSearchParams(params); for (const [k, v] of Object.entries(next)) p.set(k, v); setParams(p, { replace: "view" in next }); };
  const nameOf = (s: Status) => COLUMNS.find(([v]) => v === s)![1];

  const move = async (t: Task, to: Status) => {
    if (to === t.status) return;
    if (to === "not_done") return setAsking(t);
    const { status, notDoneReason } = t;
    setError(null);
    setPanel(null);
    try {
      await update.mutateAsync({ id: t.id, patch: { status: to } });
      undo.offer({
        title: to === "done" ? `Done: “${t.title}”` : `“${t.title}” is in ${nameOf(to)}`,
        detail: to === "done" && t.repeat !== "none" ? "The next one is on your list" : `Was in ${nameOf(status)}`,
        run: async () => { await update.mutateAsync({ id: t.id, patch: { status, ...(notDoneReason ? { notDoneReason } : {}) } }); },
      });
    } catch (e) { setError(`Couldn't move “${t.title}”. ${errorText(e, "Try again.")}`); }
  };
  const saveNotDone = async (reason: string, newDue: string | null) => {
    const t = asking!;
    try {
      await notDone.mutateAsync({ task: t, reason, newDue });
      setAsking(null);
      setPanel(null);
      undo.offer({
        title: `Not done: “${t.title}”`, detail: newDue ? `Back on your list for ${weekdayDate(toLocalDate(new Date(newDue), timeZone))}` : t.repeat !== "none" ? "The next one is on your list" : "Kept with its reason",
        run: async () => { await update.mutateAsync({ id: t.id, patch: { status: t.status } }); },
      });
    } catch { /* shown in the dialog, which stays */ }
  };
  const onDelete = async (t: Task) => {
    setError(null);
    setPanel(null);
    try {
      await remove.mutateAsync({ id: t.id, deleted: true });
      undo.offer({ title: `Deleted “${t.title}”`, detail: t.repeat === "none" ? "It's off every list" : "It won't repeat any more", run: async () => { await remove.mutateAsync({ id: t.id, deleted: false }); } });
    } catch (e) { setError(`Couldn't delete “${t.title}”. ${errorText(e, "Try again.")}`); }
  };
  const on: Actions = { open, move: (t, to) => void move(t, to), busy: (id) => update.isPending && update.variables?.id === id };
  const task = panel && "task" in panel ? shown(all.find((t) => t.id === panel.task.id) ?? panel.task) : undefined;
  const cut = !query.data && (query.isError || !online);

  return (
    <Shell kicker={wide ? weekdayDate(zone.today) : undefined} title="Tasks" onAdd={() => setSpending(true)} actions={!wide && <button type="button" className="btn min-h-11!" onClick={() => add()}>+ Task</button>}>
      <DemoBanner />
      <div className="flex flex-wrap items-center gap-2">
        <fieldset className="seg glass w-full lg:w-[340px]" style={{ borderRadius: 999 }}>
          <legend className="sr-only">Show tasks as</legend>
          {VIEWS.map(([v, l]) => <label key={v}><input type="radio" name="view" className="sr-only" checked={view === v} onChange={() => go({ view: v })} />{l}</label>)}
        </fieldset>
        <label className="field flex min-h-12! min-w-[160px] flex-1 items-center gap-2">
          <span className="text-text2"><Icon name="search" /></span>
          <input type="search" aria-label="Search tasks" placeholder="Search tasks" className="w-full min-w-0 bg-transparent text-[16px] outline-none lg:text-small" value={search} onChange={(e) => setSearch(e.target.value)} />
        </label>
        <PickSelect label="Priority" className="square" text={priority ? PRIORITY_NAME[priority as Task["priority"]] : "Priority"} on={priority !== ""} value={priority} onChange={setPriority}>
          <option value="">Any priority</option>{PRIORITIES.map((p) => <option key={p} value={p}>{PRIORITY_NAME[p]}</option>)}
        </PickSelect>
        <PickSelect label="Due" className="square" text={due ? DUE[due] : "Due"} on={due !== ""} value={due} onChange={(v) => setDue(v as DueFilter)}>
          <option value="">Any time</option>{Object.entries(DUE).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </PickSelect>
        {wide && <button type="button" className="btn" onClick={() => add()}>+ New task</button>}
      </div>

      <div className={`grid items-start gap-5 ${wide && panel ? "grid-cols-[minmax(0,1fr)_360px]" : "grid-cols-1"}`}>
        <section aria-label="Tasks" className="flex min-w-0 flex-col gap-3.5">
          {cut ? <LoadFailed what="your tasks" error={query.error} onRetry={() => void query.refetch()} />
            : !query.data ? <LoadingRows key={view} what="your tasks" />
            : hidden.length + tasks.length === 0 && filtered || (filtered && tasks.length === 0) ? (
              <div role="status" className="glass flex flex-col items-start gap-3 p-[22px] lg:p-9">
                <h2 className="wrap-anywhere text-h3 font-semibold">No tasks match{q && ` “${search.trim()}”`}{(priority || due) && ` in ${[priority && `${PRIORITY_NAME[priority as Task["priority"]]} priority`, due && DUE[due]].filter(Boolean).join(" · ")}`}</h2>
                {q && hidden.length > 0 && <p className="text-small text-text2">{hidden.length === 1 ? `“${hidden[0].title}” matches, but your filters hide it.` : `${hidden.length} tasks match, but your filters hide them.`}</p>}
                <div className="flex flex-wrap gap-2">
                  {q && hidden.length > 0 && <button type="button" className="btn min-h-11!" onClick={() => { setPriority(""); setDue(""); }}>Show {hidden.length === 1 ? "it" : "them"}</button>}
                  {(priority || due) && <button type="button" className="btn btn-outline min-h-11!" onClick={() => { setPriority(""); setDue(""); }}>Clear filters</button>}
                  {q && <button type="button" className="btn btn-outline min-h-11!" onClick={clear}>Clear search</button>}
                </div>
              </div>
            ) : view === "calendar" ? <Calendar tasks={tasks} month={month} wide={wide} zone={zone} on={on} selected={task?.id} onMonth={(m) => go({ month: m })} onAdd={(date) => add({ date })} />
            : view === "board" ? <Board tasks={tasks} all={all} zone={zone} on={on} selected={task?.id} onAdd={() => add()} filtered={filtered} />
            : tasks.some((t) => t.status !== "done" && t.status !== "not_done") || tasks.some((t) => t.status === "done" && t.completedAt && toLocalDate(new Date(t.completedAt), timeZone) === zone.today) ? <List tasks={tasks} zone={zone} on={on} />
            : <Empty title={all.length === 0 ? "No tasks yet" : "Nothing left to do"} action={<button type="button" className="btn" onClick={() => add()}>+ New task</button>}>{all.length === 0 ? "Write down the next thing you have to do." : "Everything on your list is finished. The board keeps the last 30 days."}</Empty>}
        </section>
        {panel && ("task" in panel
          ? <TaskPanel key={panel.task.id} task={task} inline={wide} zone={zone} onClose={close} onAdded={() => {}} onDelete={(t) => void onDelete(t)} onMove={(t, to) => void move(t, to)} />
          : <TaskPanel key={panel.n} draft={panel.draft} inline={wide} zone={zone} onClose={close} onAdded={() => {}} onDelete={() => {}} onMove={() => {}} />)}
      </div>

      {asking && <NotDone key={asking.id} task={asking} zone={zone} pending={notDone.isPending} error={notDone.error} onSave={(r, d) => void saveNotDone(r, d)} onClose={() => { notDone.reset(); setAsking(null); }} />}
      {spending && b && <TransactionPanel currency={b.currency} timeZone={b.timezone} onClose={() => setSpending(false)} />}
      {error ? <Notice wrong raised={undo.open} onClose={() => setError(null)}>{error}</Notice>
        : failed && !panel && <Notice wrong raised={undo.open} action="Try again" onAction={flush} onClose={flush}>Some task changes aren't saved yet. They are kept here until they are.</Notice>}
    </Shell>
  );
}
