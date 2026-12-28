import { useCategories, type Task, type TaskPatch, useProfile } from "@financetask/api";
import { addDays, dueParts, reminderAt, reminderChoices, toDue, weekdayDate, type TaskInput } from "@financetask/core";
import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { useTaskEdits } from "../../lib/taskEdits";
import { AskNotify } from "../../ui/AskNotify";
import { DateField } from "../../ui/DateField";
import { Icon } from "../../ui/Icon";
import { PanelFrame } from "../../ui/PanelFrame";
import { PRIORITIES, PRIORITY_NAME, REPEATS, type Status, type Zone } from "./parts";
import { permission } from "../../lib/notices";
import { untilClosed } from "../../lib/keepSignedIn";

export type TaskDraft = { title?: string; date?: string };
type Values = { title: string; description: string; date: string; time: string; priority: Task["priority"]; status: "todo" | "in_progress"; repeat: Task["repeat"]; remind: Task["remindMinutesBefore"]; categoryId: string | null; tags: string[] };
const fresh = (d: TaskDraft = {}): Values => ({ title: d.title ?? "", description: "", date: d.date ?? "", time: "", priority: "medium", status: "todo", repeat: "none", remind: null, categoryId: null, tags: [] });
const LONGEST = { title: 200, description: 2000, tag: 30, tags: 10 };

/** Adds a task, or edits one. Edits save as you type; an empty title waits until there is one. */
export function TaskPanel({ task, draft, inline, zone, onAdded, onClose, onDelete, onMove }: {
  task?: Task; draft?: TaskDraft; inline: boolean; zone: Zone; onAdded?: (t: { id: string; title: string }) => void; onClose: () => void; onDelete: (t: Task) => void; onMove: (t: Task, to: Status) => void;
}) {
  const id = useId();
  const titleRef = useRef<HTMLInputElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const tagButton = useRef<HTMLButtonElement>(null);
  const { edit, add, adding: unsent, dropped, flush, state } = useTaskEdits();
  const categories = useCategories();
  const [v, setV] = useState<Values>(() => (task ? { ...fresh(), ...dueParts(task.dueAt, zone.timeZone), title: task.title, description: task.description ?? "", priority: task.priority, repeat: task.repeat, remind: task.remindMinutesBefore, categoryId: task.categoryId, tags: task.tags } : fresh(draft)));
  const [tag, setTag] = useState<string | null>(null);
  const [tried, setTried] = useState(false);
  const [last, setLast] = useState<{ id: string; title: string } | null>(null);
  const [typed, setTyped] = useState({ n: 0, date: false, time: false }); // what is half typed; `n` starts both fields afresh
  const startOver = () => setTyped((x) => ({ n: x.n + 1, date: false, time: false }));
  const adding = !task;
  useEffect(() => { if (adding) titleRef.current?.focus(); else if (inline) heading.current?.focus(); }, [adding, inline]);

  const set = (c: Partial<Values>) => {
    const next = { ...v, ...c };
    // Only a task with a date can repeat or remind.
    if (!next.date) { next.time = ""; next.repeat = "none"; next.remind = null; }
    // Without a time it can only remind in the morning, that day or the day before.
    if (!next.time && next.remind !== null && next.remind !== 1440) next.remind = 0;
    setV(next);
    setLast(null);
    if (!task) return;
    const patch: TaskPatch = {};
    if ("title" in c && next.title.trim()) patch.title = next.title.trim();
    if ("description" in c) patch.description = next.description;
    if ("date" in c || "time" in c) { patch.dueAt = toDue(next.date, next.time, zone.timeZone); if (!next.date) { patch.repeat = "none"; patch.remindMinutesBefore = null; } }
    if (next.remind !== v.remind) patch.remindMinutesBefore = next.remind;
    for (const k of ["priority", "repeat", "categoryId", "tags"] as const) if (k in c) Object.assign(patch, { [k]: next[k] });
    if (Object.keys(patch).length) edit(task.id, patch);
  };
  const endTag = () => { setTag(null); requestAnimationFrame(() => { if (document.activeElement === document.body) tagButton.current?.focus(); }); };
  const addTag = () => {
    const t = (tag ?? "").trim().replace(/^#+/, "").toLowerCase().slice(0, LONGEST.tag);
    if (t && !v.tags.includes(t) && v.tags.length < LONGEST.tags) set({ tags: [...v.tags, t] });
    endTag();
  };
  const close = () => { flush(); onClose(); };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (task) return flush();
    setTried(true);
    if (!v.title.trim()) return titleRef.current?.focus();
    if (typed.date || typed.time) return;
    const input: TaskInput = { title: v.title, description: v.description.trim() || undefined, status: v.status, priority: v.priority, dueAt: toDue(v.date, v.time, zone.timeZone), remindMinutesBefore: v.remind, repeat: v.repeat, categoryId: v.categoryId, tags: v.tags };
    // It is kept and sent from above the pages, so the form is ready at once for the next one, on the same day.
    const sent = add(input);
    onAdded?.({ id: sent, title: v.title.trim() });
    if (!inline) return onClose();
    setV({ ...fresh(), date: v.date, status: v.status });
    setTried(false);
    setLast({ id: sent, title: v.title.trim() });
    titleRef.current?.focus();
  };
  const onKeyDown = (e: KeyboardEvent) => { if (e.key === "Escape" && inline && tag === null) { e.stopPropagation(); close(); } };
  const noTitle = !v.title.trim() && (task ? true : tried);
  const saving = task && state(task.id);
  const demo = useProfile().data?.isDemo, away = demo === false && permission() === "granted" && !untilClosed();
  const remindsAt = reminderAt({ dueAt: toDue(v.date, v.time, zone.timeZone), remindMinutesBefore: v.remind }, zone.timeZone);
  const sending = last && unsent.find((a) => a.id === last.id);
  const quick = [["Today", zone.today], ["Tomorrow", addDays(zone.today, 1)]] as const;

  return (
    <PanelFrame inline={inline} label={task ? "Edit task" : "New task"} onClose={close}>
      <form onSubmit={submit} onKeyDown={onKeyDown} noValidate className="flex flex-col gap-3.5">
        <div className="flex min-h-8 items-center gap-2">
          <h2 ref={heading} tabIndex={-1} className="mr-auto font-semibold outline-none">{task ? "Edit task" : "New task"}</h2>
          {saving === "failed" ? <span role="alert" className="flex items-center text-caption text-danger">Not saved<button type="button" className="btn btn-text" onClick={flush}>Try again</button></span>
            : <span role="status" className={`text-caption ${saving === "saved" ? "text-success" : "text-text2"}`}>{saving === "saving" ? "Saving…" : saving === "saved" ? (noTitle ? "" : "✓ Saved") : task ? "Saves as you type" : ""}</span>}
          <button type="button" className="round -my-1.5 -mr-2" aria-label="Close" onClick={close}><Icon name="close" /></button>
        </div>
        <label className="label">Title<input ref={titleRef} className="field" autoComplete="off" maxLength={LONGEST.title} value={v.title} aria-invalid={noTitle} aria-describedby={noTitle ? `${id}-title` : undefined} onChange={(e) => set({ title: e.target.value })} /></label>
        {noTitle && <p id={`${id}-title`} role="alert" className="-mt-2 text-caption text-danger">{task ? "Give it a title. The old one stays until you do." : "Give it a title."}</p>}
        <label className="label">Description<textarea className="field" rows={2} maxLength={LONGEST.description} value={v.description} onChange={(e) => set({ description: e.target.value })} /></label>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Quick dates">
          {quick.map(([name, d]) => <button key={name} type="button" className="chip" aria-pressed={v.date === d} onClick={() => { startOver(); set({ date: d }); }}>{name}</button>)}
          <button type="button" className="chip" aria-pressed={!v.date} onClick={() => { startOver(); set({ date: "" }); }}>No date</button>
        </div>
        <div className="grid grid-cols-1 gap-2.5 min-[360px]:grid-cols-2">
          <DateField key={`d${typed.n}`} label="Due date" value={v.date} tried={tried} onChange={(date) => set({ date })} onWrong={(date) => setTyped((x) => ({ ...x, date }))} />
          <DateField key={`t${typed.n}`} type="time" label="Time, if any" disabled={!v.date} value={v.time} tried={tried} onChange={(time) => set({ time })} onWrong={(time) => setTyped((x) => ({ ...x, time }))} />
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
          <label className="label">Reminder<select className="field" disabled={!v.date} aria-describedby={v.date ? undefined : `${id}-rep`} value={v.remind ?? ""} onChange={(e) => set({ remind: e.target.value === "" ? null : (Number(e.target.value) as Values["remind"]) })}><option value="">None</option>{reminderChoices(v.time !== "").map((c) => <option key={c.minutes} value={c.minutes}>{c.label}</option>)}</select></label>
          <label className="label">Category<select className="field" value={v.categoryId ?? ""} onChange={(e) => set({ categoryId: e.target.value || null })}><option value="">None</option>{categories.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
        </div>
        {!v.date ? <p id={`${id}-rep`} className="-mt-2 text-caption text-text2">Pick a date to make it repeat or remind you.</p> : v.repeat !== "none" && <p className="-mt-2 text-caption text-text2">The next one appears when you finish this one.</p>}
        {remindsAt && <p className="-mt-2 text-caption text-text2">{new Date(remindsAt) <= new Date() ? "That moment has already passed." : away ? "Comes up in this browser, also when FinanceTask is closed." : "Comes up while FinanceTask is open. If it's closed, the reminder waits in the bell."}</p>}
        {remindsAt && <AskNotify />}
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Tags">
          {v.tags.map((t) => <button key={t} type="button" className="chip" data-on="true" aria-label={`Remove tag ${t}`} onClick={() => { set({ tags: v.tags.filter((x) => x !== t) }); endTag(); }}>#{t}<Icon name="close" size={12} /></button>)}
          {tag !== null ? <input autoFocus className="field h-9! min-h-9! w-32! text-[16px]" aria-label="New tag" maxLength={LONGEST.tag + 1} value={tag} onChange={(e) => setTag(e.target.value)} onBlur={addTag} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addTag(); } else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); endTag(); } }} />
            : v.tags.length < LONGEST.tags && <button ref={tagButton} type="button" className="chip" onClick={() => setTag("")}>+ Tag</button>}
        </div>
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
            <button type="submit" className="btn flex-1">Add task</button>
          </div>
        )}
        {adding && inline && <p role="status" className="text-caption text-text2">{sending ? (sending.failed ? `“${last.title}” isn't added yet. It is kept at the top of the page.` : `Adding “${last.title}”…`) : last && !dropped.includes(last.id) ? `✓ Added “${last.title}”${v.date ? `. The next one is for ${weekdayDate(v.date)} too` : ""}.` : "Enter adds, and keeps this open for the next one. Esc closes."}</p>}
      </form>
    </PanelFrame>
  );
}
