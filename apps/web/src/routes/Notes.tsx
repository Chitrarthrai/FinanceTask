import { side } from "../lib/side";
import { useBudget, useDeleteNote, useNotes, useProfile, useSaveNote, useTasks, type Note, type NoteInput } from "@financetask/api";
import { addDays, clock, errorText, toLocalDate, weekdayDate } from "@financetask/core";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { aiOn } from "../lib/assistant";
import { quoted } from "../lib/format";
import { storedUser } from "../lib/lastCopy";
import { keepNoteDraft, noteDrafts } from "../lib/noteDrafts";
import { useUndo } from "../lib/undo";
import { useAutosave } from "../lib/useAutosave";
import { useOnline } from "../lib/useOnline";
import { useWide } from "../lib/useWide";
import { DemoBanner } from "../ui/Demo";
import { Icon } from "../ui/Icon";
import { NoteHelp } from "../ui/NoteHelp";
import { Shell } from "../ui/Shell";
import { Empty, LoadFailed, LoadingRows } from "../ui/States";
import { TransactionPanel } from "../ui/TransactionPanel";

const BLANK = { title: "", body: "", pinned: false, taskId: null };
const nameOf = (n: NoteInput) => n.title.trim() || n.body.trim().split("\n")[0] || "Untitled";

export function Notes() {
  const wide = useWide(), online = useOnline();
  const query = useNotes(), remove = useDeleteNote();
  const b = useBudget().data, timeZone = useProfile().data?.timezone ?? b?.timezone ?? "Asia/Kolkata";
  const undo = useUndo(), navigate = useNavigate();
  const [params] = useSearchParams();
  const isNew = (useLocation().state as { newNote?: boolean } | null)?.newNote === true;
  const [search, setSearch] = useState("");
  const [drafts, setDrafts] = useState(() => noteDrafts(storedUser()));
  const [spending, setSpending] = useState(false); // the phone's + button adds a transaction, as on every page
  const [error, setError] = useState<string | null>(null);

  const saved = query.data;
  const all = useMemo<Note[]>(() => {
    if (!saved) return [];
    return [...Object.values(drafts).filter((d) => !saved.some((n) => n.id === d.id)).map((d) => ({ ...d, updatedAt: "" })), ...saved.map((n) => ({ ...n, ...drafts[n.id] }))];
  }, [saved, drafts]);
  const q = search.trim(), low = q.toLowerCase();
  const list = low ? all.filter((n) => `${n.title}\n${n.body}`.toLowerCase().includes(low)) : all;
  const asked = params.get("note");
  const open = asked ? all.find((n) => n.id === asked) ?? (isNew && saved ? { ...BLANK, id: asked, updatedAt: "" } : undefined) : wide ? list[0] : undefined;

  const add = (title = "") => {
    const id = crypto.randomUUID();
    if (title) keep(id, { ...BLANK, id, title });
    setSearch("");
    void navigate(`/notes?note=${id}`, { state: { newNote: true } });
  };
  const keep = useCallback((id: string, n: NoteInput | undefined) => { keepNoteDraft(storedUser(), id, n); setDrafts(noteDrafts(storedUser())); }, []);
  // The note that had the focus is gone.
  const focusPage = () => requestAnimationFrame(() => document.querySelector<HTMLElement>("main h1")?.focus({ preventScroll: true }));
  const onDelete = async (n: NoteInput) => {
    setError(null);
    const title = `Deleted ${quoted(nameOf(n))}`, detail = "Undo brings it back with its text";
    if (!saved?.some((x) => x.id === n.id)) {
      void navigate("/notes", { replace: true });
      focusPage();
      if (n.title.trim() || n.body.trim()) undo.offer({ title, detail, run: async () => { keep(n.id, n); } });
      return;
    }
    try {
      await remove.mutateAsync({ id: n.id, deleted: true });
      void navigate("/notes", { replace: true });
      focusPage();
      undo.offer({ title, detail, run: () => remove.mutateAsync({ id: n.id, deleted: false }) });
    } catch (e) { setError(`Couldn't delete ${quoted(nameOf(n))}. ${errorText(e, "Try again.")}`); }
  };
  const when = (iso: string) => { const day = toLocalDate(new Date(iso), timeZone), today = toLocalDate(new Date(), timeZone); return day === today ? clock(iso, timeZone) : day === addDays(today, -1) ? "Yesterday" : weekdayDate(day); };

  const pinned = all.filter((n) => n.pinned).length;
  const listView = (
    <div ref={side} className="side flex min-w-0 flex-col gap-3">
      <div className="flex gap-2">
        <label className="field flex min-h-12! min-w-0 flex-1 items-center gap-2"><span className="text-text2"><Icon name="search" /></span><input type="search" aria-label="Search notes" placeholder="Search notes" className="w-full min-w-0 bg-transparent outline-none" value={search} onChange={(e) => setSearch(e.target.value)} /></label>
        {wide && <button type="button" className="btn min-h-12! w-12 flex-none px-0!" aria-label="New note" onClick={() => add()}><Icon name="plus" /></button>}
      </div>
      <p role="status" className={q && list.length ? "px-1 text-caption text-text2" : "sr-only"}>{q ? `${list.length} ${list.length === 1 ? "note mentions" : "notes mention"} “${q}”` : ""}</p>
      {q && list.length === 0 ? (
        <Empty title={`No notes mention ${quoted(q)}`} action={<><button type="button" className="btn btn-outline" onClick={() => setSearch("")}>Clear search</button><button type="button" className="btn btn-text" onClick={() => add(q)}>New note {quoted(q)}</button></>}>Searched titles and text in {all.length === 1 ? "your one note" : `all ${all.length} notes`}.</Empty>
      ) : (
        <ul className="flex flex-col gap-2.5">{list.map((n) => (
          <li key={n.id}><Link to={`/notes?note=${n.id}`} replace={wide} aria-current={n.id === open?.id ? "true" : undefined} className={`glass flex min-w-0 flex-col gap-0.5 rounded-[18px]! px-3.5 py-3 ${n.id === open?.id ? "bg-(--pill)! shadow-[inset_0_0_0_1.5px_var(--color-primary)]!" : ""}`}>
            <span className="flex items-center gap-2"><b className="min-w-0 flex-1 truncate text-small font-semibold">{nameOf(n)}</b>{n.pinned && <span className="tag">Pinned</span>}</span>
            <Snippet body={n.title.trim() ? n.body : n.body.trim().split("\n").slice(1).join(" ")} q={low} />
            <span className={`text-caption ${drafts[n.id] ? "text-warning" : "text-text2"}`}>{drafts[n.id] ? "Not saved yet" : when(n.updatedAt)}</span>
          </Link></li>
        ))}</ul>
      )}
    </div>
  );
  const body = () => {
    if (!saved) return query.isError || !online ? <LoadFailed what="your notes" error={query.error} onRetry={() => void query.refetch()} /> : <LoadingRows what="your notes" rows={4} />;
    if (all.length === 0 && !open) return <Empty title="No notes yet" action={<button type="button" className="btn" onClick={() => add()}>Write your first note</button>}>Jot down plans, lists or anything you'll want later.</Empty>;
    const editor = open && <Editor key={open.id} note={open} kept={drafts[open.id]} fresh={isNew && !open.title} when={when} keep={keep} onDelete={onDelete} />;
    if (!wide) return editor || listView;
    return <div className="grid grid-cols-[300px_minmax(0,1fr)] items-start gap-5 xl:grid-cols-[340px_minmax(0,1fr)]">{listView}{editor}</div>;
  };
  return (
    <Shell kicker={wide && !saved ? "\u00a0" : wide && all.length ? `${all.length} ${all.length === 1 ? "note" : "notes"}${pinned ? ` · ${pinned} pinned` : ""}` : undefined} title="Notes" back={!wide && open ? { to: "/notes", label: "Back to all notes" } : undefined} onAdd={() => setSpending(true)}
      actions={!wide && !open && <button type="button" className="btn min-h-11!" onClick={() => add()}>+ Note</button>}>
      <DemoBanner />
      {error && <p role="alert" className="text-[13px] text-danger">{error}</p>}
      {body()}
      {spending && b && <TransactionPanel currency={b.currency} timeZone={b.timezone} onClose={() => setSpending(false)} />}
    </Shell>
  );
}

/** The start of the text, or the part around what was searched for. */
function Snippet({ body, q }: { body: string; q: string }) {
  const text = body.replace(/\s+/g, " ").trim(), at = q ? text.toLowerCase().indexOf(q) : -1;
  if (!text) return null;
  const from = Math.max(0, at - 24);
  return <span className="truncate text-[13px] text-text2">{at < 0 ? text.slice(0, 120) : <>{from > 0 && "…"}{text.slice(from, at)}<mark className="rounded-sm bg-warning/30 font-semibold text-text">{text.slice(at, at + q.length)}</mark>{text.slice(at + q.length, at + 80)}</>}</span>;
}

function Editor({ note, kept, fresh, when, keep, onDelete }: { note: Note; kept: NoteInput | undefined; fresh: boolean; when: (iso: string) => string; keep: (id: string, n: NoteInput | undefined) => void; onDelete: (n: NoteInput) => Promise<void> }) {
  const { id, title, body, pinned, taskId } = note;
  const { mutateAsync } = useSaveNote();
  const remember = useCallback((n: NoteInput | undefined) => keep(id, n), [keep, id]);
  // A new note that is empty again isn't worth keeping, but one that was saved is.
  const save = useCallback(async (n: NoteInput) => { if (note.updatedAt || n.title.trim() || n.body.trim()) await mutateAsync(n); }, [mutateAsync, note.updatedAt]);
  const { value: v, state, change, drop, flush, retry } = useAutosave<NoteInput>({ start: { id, title, body, pinned, taskId }, kept, save, remember });
  const [deleting, setDeleting] = useState(false), [copied, setCopied] = useState(false);
  const tasks = useTasks().data ?? [];
  const linked = tasks.find((t) => t.id === v.taskId);
  const head = useRef<HTMLInputElement>(null);
  useEffect(() => { if (fresh) head.current?.focus(); }, [fresh]);
  const gone = async () => {
    setDeleting(true);
    // What was typed last belongs in the note that Undo brings back.
    if (note.updatedAt && !(await flush())) { setDeleting(false); return; }
    drop();
    await onDelete(v);
    setDeleting(false);
  };
  return (
    <section aria-label={nameOf(v)} className="glass-raised flex min-w-0 flex-col gap-4 p-4 lg:p-7">
      <div className="flex flex-wrap items-center gap-2">
        <span role="status" className={`mr-auto text-caption ${state.at === "saved" ? "text-success" : state.at === "failed" ? "text-danger" : "text-text2"}`}>{state.at === "waiting" ? "Saving…" : state.at === "saved" ? `✓ Saved ${when(state.time!)}` : state.at === "failed" ? "Not saved yet" : note.updatedAt ? `Edited ${when(note.updatedAt)}` : "Saves as you type"}</span>
        <button type="button" className="chip" aria-pressed={v.pinned} onClick={() => change({ ...v, pinned: !v.pinned })}>{v.pinned ? "Pinned" : "Pin"}</button>
        <button type="button" className="chip" disabled={deleting} onClick={() => void gone()}>{deleting ? "Deleting…" : "Delete"}</button>
      </div>
      {state.at === "failed" && (
        <div role="alert" className="flex flex-col gap-2 rounded-xl border border-danger/40 p-3.5 text-[13px]">
          <b className="font-semibold">Couldn't save. Your text is safe on this device.</b>
          <span className="text-text2">{state.why} We'll keep trying while this note is open. You can close the page: the text stays here until it is saved or you sign out.</span>
          <span className="flex gap-2"><button type="button" className="btn min-h-11!" onClick={retry}>Try now</button><button type="button" className="btn btn-text" onClick={() => void navigator.clipboard.writeText(`${v.title}\n\n${v.body}`.trim()).then(() => setCopied(true), () => {})}>{copied ? "Copied" : "Copy text"}</button></span>
        </div>
      )}
      <input ref={head} aria-label="Title" placeholder="Title" maxLength={120} className="-mx-2 rounded-lg bg-transparent px-2 font-display text-[26px] font-semibold tracking-tight outline-none placeholder:text-muted lg:text-[32px]" value={v.title} onChange={(e) => change({ ...v, title: e.target.value })} />
      <textarea aria-label="Text" placeholder="Write here…" maxLength={20000} className="field-sizing-content -mx-2 min-h-[240px] resize-none rounded-lg bg-transparent px-2 py-1.5 leading-relaxed outline-none placeholder:text-muted lg:min-h-[320px]" value={v.body} onChange={(e) => change({ ...v, body: e.target.value })} />
      <div className="flex flex-wrap items-end gap-3 border-t border-border pt-4">
        <label className="label w-full sm:w-[320px]">Linked task
          <select className="field" value={v.taskId ?? ""} onChange={(e) => change({ ...v, taskId: e.target.value || null })}>
            <option value="">None</option>
            {v.taskId && !linked && <option value={v.taskId}>A task closed a while ago</option>}
            {tasks.filter((t) => t.id === v.taskId || t.status === "todo" || t.status === "in_progress").map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
          </select>
        </label>
        {linked && <Link to="/tasks" state={{ openTask: linked.id }} className="btn btn-text">Open the task</Link>}
      </div>
      {aiOn() && <NoteHelp body={v.body} onReplace={(next) => change({ ...v, body: next })} />}
    </section>
  );
}
