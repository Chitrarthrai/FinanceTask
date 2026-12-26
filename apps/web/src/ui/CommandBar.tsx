import { SEARCH_LIMIT, useBudget, useCategories, useCreateTransaction, useDeleteTransaction, useNotes, useSearchTransactions, useTasks, useTransactions, type Transaction } from "@financetask/api";
import { almostQuickAdd, clock, errorText, formatMoney, fromMinor, guessCategory, monthName, parseQuickAdd, quickTask, shortDate, signedMoney, toLocalDate, toLocalTime, weekdayDate } from "@financetask/core";
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import { useNavigate } from "react-router-dom";
import { categoryColor, quoted } from "../lib/format";
import { aiOn, useAskAssistant } from "../lib/assistant";
import { usePrefs } from "../lib/prefs";
import { useUndo } from "../lib/undo";
import { useWide } from "../lib/useWide";
import { forType, toInput } from "./entry";
import { Icon, type IconName } from "./Icon";
import { findPlaces, PLACES } from "./places";

/** `stay`: it doesn't close the bar by itself. */
interface Item { key: string; icon: IconName; label: ReactNode; about: ReactNode; right?: ReactNode; go: () => void; stay?: boolean }
interface Group { name: string; note?: ReactNode; items: Item[] }
interface Live { items: Item[]; /** Tab, on a draft. */ tab?: () => void }

const KEYS = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.userAgent) ? "⌘K" : "Ctrl K";
const EXAMPLES = ["spent 120 on chai", "go to reports", "₹450"];
const MOVE = <><kbd className="kbd h-[22px]! px-1.5!">↑</kbd><kbd className="kbd h-[22px]! px-1.5!">↓</kbd></>;

/** Jump to a page, find anything, or add an expense in one line. */
export function CommandBar() {
  const input = useRef<HTMLInputElement>(null);
  const live = useRef<Live>({ items: [] });
  const id = useId();
  const wide = useWide();
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(0);

  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        input.current?.focus();
        input.current?.select();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const type = (value: string) => { setText(value); setAt(0); setOpen(true); };
  const close = () => { setText(""); setAt(0); setOpen(false); input.current?.blur(); };
  const run = (i: number) => {
    const item = live.current.items[i];
    if (!item) return;
    item.go();
    if (!item.stay) close();
  };
  const onKeyDown = (e: KeyboardEvent) => {
    const { items, tab } = live.current;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setOpen(true);
      if (items.length) setAt((Math.min(at, items.length - 1) + (e.key === "ArrowDown" ? 1 : items.length - 1)) % items.length);
    } else if (e.key === "Enter" && open) {
      e.preventDefault();
      if (!e.repeat) run(Math.min(at, items.length - 1));
    } else if (e.key === "Tab" && !e.shiftKey && open && tab) {
      e.preventDefault();
      tab();
      close();
    } else if (e.key === "Escape") { if (open) setOpen(false); else setText(""); }
  };

  return (
    <div role="search" className="relative w-full max-w-[560px]">
      <div className="glass-raised flex h-12 items-center gap-2.5 pl-4 pr-2 focus-within:outline-2 focus-within:outline-primary">
        <span className="text-muted"><Icon name="search" size={18} /></span>
        <input
          ref={input} role="combobox" aria-label="Ask or do anything" aria-expanded={open} aria-controls={`${id}-list`} aria-autocomplete="list" aria-activedescendant={open ? `${id}-${at}` : undefined}
          className="min-w-0 flex-1 bg-transparent text-small outline-none" placeholder={wide ? "Ask or do anything · “spent 250 on zomato” · “go to settings”" : "Ask or do anything"} autoComplete="off" maxLength={200}
          value={text} onChange={(e) => type(e.target.value)} onFocus={() => setOpen(true)} onBlur={() => setOpen(false)} onKeyDown={onKeyDown}
        />
        <kbd className="kbd">{open ? "Esc" : KEYS}</kbd>
      </div>
      {open && <Results id={id} text={text.trim()} at={at} live={live} onAt={setAt} onRun={run} onType={type} onClose={close} />}
    </div>
  );
}

function useSettled(value: string): string {
  const [settled, setSettled] = useState(value);
  useEffect(() => { const t = setTimeout(() => setSettled(value), 250); return () => clearTimeout(t); }, [value]);
  return settled;
}

/** Only there while the bar is open, so nothing is asked of the server before. */
function Results({ id, text, at, live, onAt, onRun, onType, onClose }: { id: string; text: string; at: number; live: RefObject<Live>; onAt: (i: number) => void; onRun: (i: number) => void; onType: (text: string) => void; onClose: () => void }) {
  const navigate = useNavigate();
  const ask = useAskAssistant();
  const [prefs, setPrefs] = usePrefs();
  const undo = useUndo();
  const b = useBudget().data;
  const categories = useCategories().data;
  const recent = useTransactions(b?.today.slice(0, 7) ?? new Date().toISOString().slice(0, 7)).data;
  const tasks = useTasks().data, notes = useNotes().data;
  const create = useCreateTransaction({ timeZone: b?.timezone }), remove = useDeleteTransaction();
  const entry = useRef<{ text: string; id: string }>(undefined); // the same for every try at saving one line

  const q = text.replace(/^(go to|open|show)\s+/i, "").trim(), low = q.toLowerCase();
  const task = quickTask(text);
  const draft = task ? null : parseQuickAdd(text, b?.today);
  const settled = useSettled(q);
  const asked = settled.length > 1 && !task && !draft ? settled : null;
  const search = useSearchTransactions(asked ? { text: asked } : null);
  const waiting = q.length > 1 && !task && !draft && (settled !== q || search.isLoading);

  const groups: Group[] = [];
  let card: ReactNode = null, tab: (() => void) | undefined;
  const month = monthName(b?.today.slice(0, 7) ?? toLocalDate(new Date(), "Asia/Kolkata").slice(0, 7));

  if (draft && b) {
    const past = recent ?? [], options = forType(categories ?? [], "expense");
    const categoryId = guessCategory(draft.title, "expense", past, options), category = options.find((c) => c.id === categoryId);
    const now = new Date(), today = toLocalDate(now, b.timezone), date = draft.date ?? today, counts = !category || category.kind === "pocket", left = b.remainingToday - (counts ? draft.amount : 0);
    const save = async () => {
      if (create.isPending) return;
      const made = toInput({ type: "expense", amount: fromMinor(draft.amount).toFixed(2), title: draft.title, categoryId, date, time: date === today ? toLocalTime(now, b.timezone) : "12:00", method: "upi", notes: "" }, today, b.timezone);
      if (!("input" in made)) return;
      if (entry.current?.text !== text) entry.current = { text, id: crypto.randomUUID() };
      try {
        const t = await create.mutateAsync({ ...made.input, id: entry.current.id });
        undo.offer({ title: `Added “${t.title}”`, amount: formatMoney(t.amount, b.currency), detail: `${category ? `In ${category.name}` : "Without a category"}, ${date === today ? "today" : weekdayDate(date)}`, run: async () => { await remove.mutateAsync({ id: t.id, month: t.localDate.slice(0, 7) }); } });
        onClose();
      } catch { /* shown on the card, which stays */ }
    };
    tab = () => void navigate("/transactions", { state: { draft } });
    const choices: Item[] = [{ key: "save", icon: "plus", label: "Save expense", about: "", stay: true, go: () => void save() }, { key: "change", icon: "note", label: "Change details", about: "", go: tab }];
    groups.push({ name: "Draft", items: choices });
    card = (
      <div className="rounded-[20px] border border-dashed border-(--past) bg-(--past-bg) p-4">
        <p className="flex items-center justify-between gap-3"><span className="tag border-dashed!" style={{ "--tone": "var(--past)" } as React.CSSProperties}>Draft · not saved yet</span><span className="text-caption text-text2">Read from what you typed</span></p>
        <p className="mt-2 flex flex-wrap items-baseline gap-x-3"><b className="num amt text-[30px] font-bold">{formatMoney(draft.amount, b.currency)}</b><span className="wrap-anywhere text-small">{draft.title}</span></p>
        <p className="mt-2 flex flex-wrap gap-2 text-small font-semibold">
          <span className="flex min-h-9 items-center gap-2 rounded-full border border-borderStrong px-3"><span className="bead size-3.5" style={{ "--c": category ? categoryColor(category.color) : "var(--color-muted)" } as React.CSSProperties} aria-hidden="true" />{category ? `${category.name} · guessed` : "No category"}</span>
          <span className="flex min-h-9 items-center rounded-full border border-borderStrong px-3">{date === today ? `Today · ${clock(now.toISOString(), b.timezone)}` : weekdayDate(date)}</span>
          <span className="flex min-h-9 items-center rounded-full border border-borderStrong px-3">UPI</span>
        </p>
        {b.health !== "unconfigured" && <p className="mt-2.5 text-[13px] text-text2">{!counts ? `${category.name} isn't pocket money, so today's number stays.` : date !== today ? `It counts on ${weekdayDate(date)}, not today.` : left < 0 ? <>After saving, over today: <b className="num amt text-text">{formatMoney(-left, b.currency)}</b></> : <>After saving, left today: <b className="num amt text-text">{formatMoney(left, b.currency)}</b></>}</p>}
        {create.isError && <p role="alert" className="mt-2 text-[13px] text-danger">Not saved. {errorText(create.error, "Check your connection and try again.")}</p>}
        <div role="listbox" id={`${id}-list`} aria-label="Results" className="mt-3 flex flex-wrap gap-2">
          {choices.map((c, i) => (
            <div key={c.key} id={`${id}-${i}`} role="option" aria-selected={i === at} onMouseDown={(e) => e.preventDefault()} onClick={() => onRun(i)} className={`btn ${i ? "btn-outline" : ""} ${i === at ? "outline-2 outline-offset-2 outline-(--focus)" : ""}`}>
              {i === 0 && create.isPending ? "Saving…" : c.label}<kbd aria-hidden="true" className="kbd h-[22px]! border-current! px-1.5! text-[11px]! text-current!">{i ? "Tab" : "↵"}</kbd>
            </div>
          ))}
        </div>
      </div>
    );
  } else if (task) {
    groups.push({ name: "Actions", items: [{ key: "task", icon: "tasks", label: `Add task ${quoted(task)}`, about: "Opens the form. Nothing is saved yet", go: () => void navigate("/tasks", { state: { newTask: { title: task } } }) }] });
  } else {
    const goTo = (p: (typeof PLACES)[number]): Item => ({ key: p.to, icon: p.icon, label: p.label, about: p.about, go: () => void navigate(p.to) });
    const actions: (Item & { words: string })[] = [
      { key: "a-expense", icon: "plus", label: "New expense", about: "Or type “spent 250 on zomato”", words: "add new expense spend", go: () => void navigate("/transactions", { state: { add: "expense" } }) },
      { key: "a-income", icon: "up", label: "New income", about: "Money that came in", words: "add new income earned", go: () => void navigate("/transactions", { state: { add: "income" } }) },
      { key: "a-task", icon: "tasks", label: "New task", about: "Or type “task: call the bank”", words: "add new task todo reminder", go: () => void navigate("/tasks", { state: { newTask: {} } }) },
      { key: "a-note", icon: "note", label: "New note", about: "Opens an empty note", words: "add new note write", go: () => void navigate(`/notes?note=${crypto.randomUUID()}`, { state: { newNote: true } }) },
      { key: "a-report", icon: "download", label: `${month} report`, about: "Save it as PDF or CSV", words: "export download report pdf csv print", go: () => void navigate("/reports") },
      { key: "a-hide", icon: prefs.privacy ? "eye" : "eyeOff", label: prefs.privacy ? "Show amounts" : "Hide amounts", about: "Dots over every amount", words: "hide show amounts privacy private", go: () => setPrefs({ privacy: !prefs.privacy }) },
    ];
    if (!q) {
      groups.push({ name: "Actions", items: actions.slice(0, 4) }, { name: "Pages", items: PLACES.slice(0, 6).filter((p) => p.to !== "/repeats").map(goTo) });
    } else {
      const words = low.split(/\s+/);
      const pages = findPlaces(q).slice(0, 4), acts = actions.filter((a) => words.every((w) => w.length > 1 && a.words.split(" ").some((x) => x.startsWith(w)))).slice(0, 3);
      if (pages.length) groups.push({ name: "Pages", items: pages.map(goTo) });
      if (acts.length) groups.push({ name: "Actions", items: acts });
      // What this month already loaded is there at once; the other months follow.
      const near = (recent ?? []).filter((t) => t.title.toLowerCase().includes(low));
      const list = search.data && settled === q ? search.data : near, all = search.data !== undefined && settled === q;
      const open = (t: Transaction) => void navigate(`/transactions?month=${t.localDate.slice(0, 7)}`, { state: { openId: t.id } });
      const sums = (["expense", "income"] as const).map((type) => [type, list.filter((t) => t.type === type && t.reviewStatus === "approved").reduce((s, t) => s + t.amount, 0)] as const).filter(([, v]) => v > 0);
      if (list.length && b) {
        groups.push({
          name: "Transactions",
          note: !all ? null : list.length >= SEARCH_LIMIT ? <> · the newest {SEARCH_LIMIT}</> : <> · {list.length} {list.length === 1 ? "match" : "matches"}{sums.map(([type, v]) => <span key={type}> · <span className="amt">{formatMoney(v, b.currency)}</span>{type === "income" || sums.length > 1 ? (type === "income" ? " in" : " out") : ""}</span>)}</>,
          items: list.slice(0, 3).map((t) => ({ key: t.id, icon: "money", label: t.title, about: [t.reviewStatus === "pending" && "To review, not counted", categories?.find((c) => c.id === t.categoryId)?.name, t.localDate.slice(0, 4) === b.today.slice(0, 4) ? weekdayDate(t.localDate) : `${shortDate(t.localDate)} ${t.localDate.slice(0, 4)}`].filter(Boolean).join(" · "), right: <span className="num amt font-semibold">{signedMoney(t, b.currency)}</span>, go: () => open(t) })),
        });
        if (list.length > 3) groups.push({ name: "", items: [{ key: "all", icon: "search", label: `Show all ${quoted(q)} transactions`, about: "Opens Transactions with this search", go: () => void navigate("/transactions", { state: { restore: { search: q, type: "all", category: "", source: "", everywhere: true } } }) }] });
      }
      const jobs = (tasks ?? []).filter((t) => t.title.toLowerCase().includes(low)).slice(0, 3);
      if (jobs.length) groups.push({ name: "Tasks", items: jobs.map((t) => ({ key: t.id, icon: "tasks", label: t.title, about: t.status === "done" ? "Done" : t.status === "not_done" ? "Not done" : t.dueAt && b ? `Due ${weekdayDate(toLocalDate(new Date(t.dueAt), b.timezone))}` : "No date", go: () => void navigate("/tasks", { state: { openTask: t.id } }) })) });
      const pages2 = (notes ?? []).filter((n) => `${n.title}\n${n.body}`.toLowerCase().includes(low)).slice(0, 2);
      if (pages2.length) groups.push({ name: "Notes", items: pages2.map((n) => ({ key: n.id, icon: "note", label: n.title.trim() || n.body.trim().split("\n")[0] || "Untitled", about: "Note", go: () => void navigate(`/notes?note=${n.id}`) })) });
    }
  }

  if (aiOn() && q && !draft && !task) groups.push({ name: "Assistant", items: [{ key: "ask", icon: "ai", label: `Ask ${quoted(text)}`, about: "Opens the assistant. Nothing is sent yet", go: () => ask(text) }] });
  const items = groups.flatMap((g) => g.items), active = Math.min(at, items.length - 1);
  useEffect(() => { live.current = { items, tab }; });
  useEffect(() => { document.getElementById(`${id}-${active}`)?.scrollIntoView?.({ block: "nearest" }); }, [id, active]);
  let n = 0;
  return (
    <div className="drop glass-overlay absolute left-1/2 top-14 z-20 flex max-h-[min(620px,calc(100dvh-100px))] w-[max(100%,min(680px,60vw))] -translate-x-1/2 flex-col overflow-hidden p-0!" onMouseDown={(e) => e.preventDefault()}>
      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        {card ?? (items.length > 0 ? (
          <div id={`${id}-list`} role="listbox" aria-label="Results">
            {groups.map((g, gi) => (
              <div key={g.name || gi} role="group" aria-label={g.name || "More"}>
                {g.name && <p aria-hidden="true" className="px-3 pb-1 pt-2.5 font-mono text-[12px] font-bold uppercase text-text2">{g.name}{g.note}</p>}
                {g.items.map((it) => {
                  const i = n++;
                  return (
                    <div key={it.key} id={`${id}-${i}`} role="option" aria-selected={i === active} onClick={() => onRun(i)} onMouseMove={() => { if (i !== at) onAt(i); }} className={`flex min-h-[52px] cursor-pointer items-center gap-3 rounded-[16px] px-3 text-small ${i === active ? "bg-(--pill) shadow-[inset_0_0_0_1.5px_var(--focus)]" : ""}`}>
                      <span className="grid size-8 flex-none place-items-center rounded-[10px] bg-(--track) text-text2"><Icon name={it.icon} size={16} /></span>
                      <span className="flex min-w-0 flex-1 flex-col"><span className="truncate font-semibold">{it.label}</span>{it.about && <span className="truncate text-caption text-text2">{it.about}</span>}</span>
                      {it.right}
                      <kbd aria-hidden="true" className="kbd h-[24px]! flex-none px-1.5! text-[11px]!">↵</kbd>
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        ) : !waiting && !search.isError && (
          <div className="flex flex-col items-start gap-2.5 p-3">
            <p className="wrap-anywhere text-body font-semibold">{almostQuickAdd(text) ? "Almost an expense" : `Nothing matches “${q}”`}</p>
            <p className="text-small text-text2">{almostQuickAdd(text) ? "Write the whole amount and what it was for, like “spent 250 on zomato”." : "No page, transaction, task or note has that. You can search by amount, name or note, or type an expense."}</p>
            <div className="flex flex-wrap gap-2">{EXAMPLES.map((x) => <button key={x} type="button" tabIndex={-1} className="chip" onClick={() => onType(x)}>{x}</button>)}</div>
          </div>
        ))}
        {waiting && <p className="px-3 py-2 text-caption text-text2">Searching every month…</p>}
        {search.isError && asked && <p className="px-3 py-2 text-caption text-warning">Couldn't search the other months. {errorText(search.error, "")}</p>}
      </div>
      <p role="status" className="sr-only">{draft ? "Draft. Enter saves it, Tab opens the form." : waiting ? "" : `${items.length} ${items.length === 1 ? "result" : "results"}`}</p>
      <p aria-hidden="true" className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-border px-4 py-2.5 text-caption text-text2"><span>Results change as you type.</span><b className="font-semibold text-text">Nothing is saved until you press Save.</b><span className="flex items-center gap-1.5">{MOVE} move</span></p>
    </div>
  );
}
