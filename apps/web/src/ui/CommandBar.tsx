import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { useBudget, useTransactions } from "@financetask/api";
import { formatMoney, parseQuickAdd, shortDate, signedMoney } from "@financetask/core";
import { useNavigate } from "react-router-dom";
import { Icon } from "./Icon";
import { PAGES } from "./pages";

/** Jump to a page, find a transaction, or start an expense. Adding only opens the form; nothing is saved from here. */
export function CommandBar() {
  const navigate = useNavigate();
  const b = useBudget().data;
  const month = b?.today.slice(0, 7);
  const recent = useTransactions(month ?? new Date().toISOString().slice(0, 7)).data;
  const input = useRef<HTMLInputElement>(null);
  const id = useId();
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

  const q = text.trim().toLowerCase().replace(/^(go to|open)\s+/, "");
  const task = /^(?:add |new )?task:?\s+(\S.*)$/i.exec(text.trim())?.[1];
  const draft = task ? null : parseQuickAdd(text);
  const items: { key: string; label: ReactNode; hint: string; go: () => void }[] = [];
  if (draft && b) items.push({ key: "add", label: <>Add expense <span className="amt">{formatMoney(draft.amount, b.currency)}</span> · {draft.title}</>, hint: "Opens the form · nothing is saved yet", go: () => navigate("/transactions", { state: { draft } }) });
  if (task) items.push({ key: "task", label: `Add task: ${task}`, hint: "Opens the form · nothing is saved yet", go: () => navigate("/tasks", { state: { newTask: { title: task } } }) });
  for (const p of PAGES) if (!q || p.label.toLowerCase().includes(q)) items.push({ key: p.to, label: `Go to ${p.label}`, hint: "page", go: () => navigate(p.to) });
  if (q && b) {
    for (const t of (recent ?? []).filter((r) => r.title.toLowerCase().includes(q)).slice(0, 4)) {
      items.push({ key: t.id, label: <>{t.title} · <span className="amt">{signedMoney(t, b.currency)}</span></>, hint: shortDate(t.localDate), go: () => navigate(`/transactions?month=${t.localDate.slice(0, 7)}`, { state: { openId: t.id } }) });
    }
  }
  const active = Math.min(at, items.length - 1);
  const run = (i: number) => {
    items[i]?.go();
    setText("");
    setOpen(false);
    input.current?.blur();
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setOpen(true);
      setAt((active + (e.key === "ArrowDown" ? 1 : items.length - 1)) % Math.max(1, items.length));
    } else if (e.key === "Enter" && open) {
      e.preventDefault();
      run(active);
    } else if (e.key === "Escape") setOpen(false);
  };

  return (
    <div role="search" className="relative w-full max-w-[560px]">
      <div className="glass-raised flex h-12 items-center gap-2.5 pl-4 pr-2 focus-within:outline-2 focus-within:outline-primary">
        <span className="text-muted"><Icon name="search" size={18} /></span>
        <input
          ref={input} role="combobox" aria-label="Ask or do anything" aria-expanded={open} aria-controls={`${id}-list`} aria-autocomplete="list"
          aria-activedescendant={open && items.length ? `${id}-${active}` : undefined}
          className="min-w-0 flex-1 bg-transparent text-small outline-none" placeholder="Ask or do anything · “spent 250 on zomato” · “go to settings”" autoComplete="off"
          value={text} onChange={(e) => { setText(e.target.value); setAt(0); setOpen(true); }} onFocus={() => setOpen(true)} onBlur={() => setOpen(false)} onKeyDown={onKeyDown}
        />
        <kbd className="kbd">⌘K</kbd>
      </div>
      {open && (
        <ul id={`${id}-list`} role="listbox" aria-label="Results" className="glass-overlay absolute inset-x-0 top-14 z-20 p-2">
          {items.map((it, i) => (
            <li key={it.key} id={`${id}-${i}`} role="option" aria-selected={i === active} onMouseDown={(e) => e.preventDefault()} onClick={() => run(i)} onMouseMove={() => setAt(i)} className={`flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-[14px] px-3 text-small ${i === active ? "bg-(--pill)" : ""}`}>
              <span className="truncate">{it.label}</span><span className="flex-none text-caption text-text2">{it.hint}</span>
            </li>
          ))}
          {items.length === 0 && <li className="px-3 py-2.5 text-small text-text2">Nothing found. Try “spent 250 on zomato”.</li>}
        </ul>
      )}
    </div>
  );
}
