import type { Task } from "@financetask/api";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { Icon } from "../../ui/Icon";
import { COLUMNS, type Status } from "./parts";

const WIDTH = 180, ROW = 44;

/** Which column a card goes to. The arrows only point; Enter or a click moves it. */
export function MoveMenu({ t, busy, onMove }: { t: Task; busy: boolean; onMove: (to: Status) => void }) {
  const [at, setAt] = useState<{ left: number; top: number } | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const items = COLUMNS.filter(([s]) => s !== t.status);
  const toggle = () => {
    if (at) return setAt(null);
    const r = button.current!.getBoundingClientRect(), height = items.length * ROW + 12;
    setAt({ left: Math.max(8, Math.min(r.right, window.innerWidth - 8) - WIDTH), top: r.bottom + height > window.innerHeight ? Math.max(8, r.top - height) : r.bottom });
  };
  const back = () => { setAt(null); button.current?.focus(); };
  const open = at !== null;
  useEffect(() => {
    if (!open) return;
    menu.current?.querySelector("button")?.focus({ preventScroll: true });
    const outside = (e: PointerEvent) => { if (!menu.current?.contains(e.target as Node) && !button.current?.contains(e.target as Node)) setAt(null); };
    const gone = () => setAt(null);
    document.addEventListener("pointerdown", outside);
    window.addEventListener("scroll", gone, true);
    window.addEventListener("resize", gone);
    return () => { document.removeEventListener("pointerdown", outside); window.removeEventListener("scroll", gone, true); window.removeEventListener("resize", gone); };
  }, [open]);
  const onKeyDown = (e: KeyboardEvent) => {
    const all = [...menu.current!.querySelectorAll("button")], now = all.indexOf(document.activeElement as HTMLButtonElement);
    const to = e.key === "ArrowDown" ? now + 1 : e.key === "ArrowUp" ? now - 1 : e.key === "Home" ? 0 : e.key === "End" ? all.length - 1 : null;
    if (e.key === "Escape" || e.key === "Tab") { e.preventDefault(); e.stopPropagation(); back(); }
    else if (to !== null) { e.preventDefault(); all[(to + all.length) % all.length].focus(); }
  };
  return (
    <>
      <button ref={button} type="button" className="round absolute right-0 top-0 text-text2" aria-label={`Move “${t.title}”`} title="Move to…" aria-haspopup="menu" aria-expanded={open} disabled={busy} onClick={toggle}><Icon name="move" size={16} /></button>
      {at && createPortal(
        <div ref={menu} role="menu" aria-label={`Move “${t.title}” to`} onKeyDown={onKeyDown} style={{ ...at, width: WIDTH }} className="glass-overlay fixed z-30 flex flex-col rounded-[18px]! p-1.5">
          {items.map(([s, name, tone]) => (
            <button key={s} type="button" role="menuitem" tabIndex={-1} style={{ minHeight: ROW }} className="flex cursor-pointer items-center gap-2.5 rounded-xl px-3 text-left text-small font-medium hover:bg-(--pill) focus:bg-(--pill)" onClick={() => { back(); onMove(s); }}>
              <span className="size-2 rounded-full" style={{ background: tone }} aria-hidden="true" />{name}{s === "not_done" && "…"}
            </button>
          ))}
        </div>, document.body)}
    </>
  );
}
