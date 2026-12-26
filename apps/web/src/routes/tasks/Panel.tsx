import { useCategories, useCreateTask, type Task, type TaskPatch } from "@financetask/api";
import { addDays, dueParts, errorText, toDue, weekdayDate, type TaskInput } from "@financetask/core";
import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { useTaskEdits } from "../../lib/taskEdits";
import { Icon } from "../../ui/Icon";
import { PRIORITIES, PRIORITY_NAME, REPEATS, type Status, type Zone } from "./parts";

export type TaskDraft = { title?: string; date?: string };
type Values = { title: string; description: string; date: string; time: string; priority: Task["priority"]; status: "todo" | "in_progress"; repeat: Task["repeat"]; categoryId: string | null; tags: string[] };
const fresh = (d: TaskDraft = {}): Values => ({ title: d.title ?? "", description: "", date: d.date ?? "", time: "", priority: "medium", status: "todo", repeat: "none", categoryId: null, tags: [] });
const LONGEST = { title: 200, description: 2000, tag: 30, tags: 10 };

/** Beside the page on desktop, a sheet from below on phones. */
function Frame({ inline, label, onClose, children }: { inline: boolean; label: string; onClose: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (!inline) dialog.current?.showModal(); }, [inline]);
  return inline ? <aside className="panel glass-raised" aria-label={label}>{children}</aside>
    : <dialog ref={dialog} aria-label={label} className="panel glass-overlay" onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>{children}</dialog>;
}

/** Adds a task, or edits one. Edits save as you type; an empty title waits until there is one. */
export function TaskPanel({ task, draft, inline, zone, onClose, onAdded, onDelete, onMove }: {
  task?: Task; draft?: TaskDraft; inline: boolean; zone: Zone; onClose: () => void; onAdded: (t: Task) => void; onDelete: (t: Task) => void; onMove: (t: Task, to: Status) => void;
}) {
  const id = useId();
  const titleRef = useRef<HTMLInputElement>(null);
  const entry = useRef<string>(undefined); // the same for every try at saving one task
  const { edit, flush, state } = useTaskEdits();
  const categories = useCategories();
  const create = useCreateTask();
  const [v, setV] = useState<Values>(() => (task ? { ...fresh(), ...dueParts(task.dueAt, zone.timeZone), title: task.title, description: task.description ?? "", priority: task.priority, repeat: task.repeat, categoryId: task.categoryId, tags: task.tags } : fresh(draft)));
  const [tag, setTag] = useState<string | null>(null);
  const [tried, setTried] = useState(false);
  const [added, setAdded] = useState<string | null>(null);
  const adding = !task;
  useEffect(() => { if (adding) titleRef.current?.focus(); }, [adding]);

  const set = (c: Partial<Values>) => {
    const next = { ...v, ...c };
    // Only a task with a date can repeat or remind.
    if (!next.date) { next.time = ""; next.repeat = "none"; }
    setV(next);
    setAdded(null);
    if (!task) return;
    const patch: TaskPatch = {};
    if ("title" in c && next.title.trim()) patch.title = next.title.trim();
    if ("description" in c) patch.description = next.description;
    if ("date" in c || "time" in c) { patch.dueAt = toDue(next.date, next.time, zone.timeZone); if (!next.date) { patch.repeat = "none"; patch.remindMinutesBefore = null; } }
    for (const k of ["priority", "repeat", "categoryId", "tags"] as const) if (k in c) Object.assign(patch, { [k]: next[k] });
    if (Object.keys(patch).length) edit(task.id, patch);
  };
  const addTag = () => {
    const t = (tag ?? "").trim().replace(/^#+/, "").toLowerCase().slice(0, LONGEST.tag);
    if (t && !v.tags.includes(t) && v.tags.length < LONGEST.tags) set({ tags: [...v.tags, t] });
    setTag(null);
  };
  const close = () => { flush(); onClose(); };
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (task) return flush();
    if (create.isPending) return;
    setTried(true);
    if (!v.title.trim()) return titleRef.current?.focus();
    const input: TaskInput = { title: v.title, description: v.description.trim() || undefined, status: v.status, priority: v.priority, dueAt: toDue(v.date, v.time, zone.timeZone), remindMinutesBefore: null, repeat: v.repeat, categoryId: v.categoryId, tags: v.tags };
    try {
      const t = await create.mutateAsync({ id: (entry.current ??= crypto.randomUUID()), input });
      entry.current = undefined;
      onAdded(t);
      if (!inline) return onClose();
      // Ready for the next one, on the same day.
      setV({ ...fresh(), date: v.date, status: v.status });
      setTried(false);
      setAdded(t.title);
      titleRef.current?.focus();
    } catch { /* shown below; what was typed stays */ }
  };
  const onKeyDown = (e: KeyboardEvent) => { if (e.key === "Escape" && inline && tag === null) { e.stopPropagation(); close(); } };
  const noTitle = !v.title.trim() && (task ? true : tried);
  const saving = task && state(task.id);
  const quick = [["Today", zone.today], ["Tomorrow", addDays(zone.today, 1)]] as const;

  return (
    <Frame inline={inline} label={task ? "Edit task" : "New task"} onClose={close}>
      <form onSubmit={(e) => void submit(e)} onKeyDown={onKeyDown} noValidate className="flex flex-col gap-3.5">
        <div className="flex min-h-8 items-center gap-2">
          <h2 className="mr-auto font-semibold">{task ? "Edit task" : "New task"}</h2>
          {saving === "failed" ? <span role="alert" className="flex items-center text-caption text-danger">Not saved<button type="button" className="btn btn-text" onClick={flush}>Try again</button></span>
            : <span role="status" className={`text-caption ${saving === "saved" ? "text-success" : "text-text2"}`}>{saving === "saving" ? "Saving…" : saving === "saved" ? "✓ Saved" : task ? "Saves as you type" : ""}</span>}
          <button type="button" className="round -my-1.5 -mr-2" aria-label="Close" onClick={close}><Icon name="close" /></button>
        </div>
        <label className="label">Title<input ref={titleRef} className="field" autoComplete="off" maxLength={LONGEST.title} value={v.title} aria-invalid={noTitle} aria-describedby={noTitle ? `${id}-title` : undefined} onChange={(e) => set({ title: e.target.value })} /></label>
        {noTitle && <p id={`${id}-title`} role="alert" className="-mt-2 text-caption text-danger">{task ? "Give it a title. The old one stays until you do." : "Give it a title."}</p>}
        <label className="label">Description<textarea className="field" rows={2} maxLength={LONGEST.description} value={v.description} onChange={(e) => set({ description: e.target.value })} /></label>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Quick dates">
          {quick.map(([name, d]) => <button key={name} type="button" className="chip" aria-pressed={v.date === d} onClick={() => set({ date: d })}>{name}</button>)}
          <button type="button" className="chip" aria-pressed={!v.date} onClick={() => set({ date: "" })}>No date</button>
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          <label className="label">Due date<input type="date" className="field" value={v.date} onChange={(e) => set({ date: e.target.value })} /></label>
          <label className="label">Time, if any<input type="time" className="field" disabled={!v.date} value={v.time} onChange={(e) => set({ time: e.target.value })} /></label>
        </div>
        <fieldset className="flex flex-col gap-1.5">
          <legend className="mb-1.5 text-[13px] font-medium text-text2">Priority</legend>
          <div className="seg glass" style={{ borderRadius: 999 }}>
            {PRIORITIES.map((p) => <label key={p} className="px-1!"><input type="radio" name={`${id}-p`} className="sr-only" checked={v.priority === p} onChange={() => set({ priority: p })} />{PRIORITY_NAME[p]}</label>)}
          </div>
        </fieldset>
        <div className="grid grid-cols-2 gap-2.5">
          {adding && <label className="label">Column<select className="field" value={v.status} onChange={(e) => set({ status: e.target.value as Values["status"] })}><option value="todo">To do</option><option value="in_progress">In progress</option></select></label>}
          <label className="label">Repeat<select className="field" disabled={!v.date} aria-describedby={v.date ? undefined : `${id}-rep`} value={v.repeat} onChange={(e) => set({ repeat: e.target.value as Values["repeat"] })}>{Object.entries(REPEATS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <label className="label">Category<select className="field" value={v.categoryId ?? ""} onChange={(e) => set({ categoryId: e.target.value || null })}><option value="">None</option>{categories.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
        </div>
        {!v.date ? <p id={`${id}-rep`} className="-mt-2 text-caption text-text2">Pick a date to make it repeat.</p> : v.repeat !== "none" && <p className="-mt-2 text-caption text-text2">The next one appears when you finish this one.</p>}
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Tags">
          {v.tags.map((t) => <button key={t} type="button" className="chip" data-on="true" aria-label={`Remove tag ${t}`} onClick={() => set({ tags: v.tags.filter((x) => x !== t) })}>#{t}<Icon name="close" size={12} /></button>)}
          {tag !== null ? <input autoFocus className="field h-9! min-h-9! w-32! text-[16px]" aria-label="New tag" maxLength={LONGEST.tag + 1} value={tag} onChange={(e) => setTag(e.target.value)} onBlur={addTag} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addTag(); } else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setTag(null); } }} />
            : v.tags.length < LONGEST.tags && <button type="button" className="chip" onClick={() => setTag("")}>+ Tag</button>}
        </div>
        {create.error && <p role="alert" className="text-caption text-danger">Not added. {errorText(create.error, "Try again.")}</p>}
        {task ? (
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn btn-danger" onClick={() => onDelete(task)}>Delete</button>
            {task.status === "todo" || task.status === "in_progress" ? <>
              <button type="button" className="btn btn-outline" onClick={() => { flush(); onMove(task, "not_done"); }}>Not done…</button>
              <button type="button" className="btn flex-1" onClick={() => { flush(); onMove(task, "done"); }}>Mark done</button>
            </> : <button type="button" className="btn flex-1" onClick={() => { flush(); onMove(task, "todo"); }}>Back to To do</button>}
          </div>
        ) : (
          <div className="flex gap-2">
            <button type="button" className="btn btn-outline" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn flex-1" disabled={create.isPending}>{create.isPending ? "Adding…" : create.error ? "Try again" : "Add task"}</button>
          </div>
        )}
        {adding && inline && <p role="status" className="text-caption text-text2">{added ? `✓ Added “${added}”${v.date ? `. The next one is for ${weekdayDate(v.date)} too` : ""}.` : "Enter adds, and keeps this open for the next one. Esc closes."}</p>}
      </form>
    </Frame>
  );
}
