import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useBell, type BellItem } from "../lib/reminders";
import { Icon } from "./Icon";

const LOOK = { task: { icon: "tasks", bg: "var(--pill)", color: "var(--color-text)" }, warn: { icon: "warn", bg: "color-mix(in srgb, var(--color-warning) 16%, transparent)", color: "var(--color-warning)" }, over: { icon: "warn", bg: "color-mix(in srgb, var(--color-danger) 16%, transparent)", color: "var(--color-danger)" } } as const;

export function Bell() {
  const { items, unread, readAll, failed } = useBell();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="round glass relative" style={{ borderRadius: 999 }} aria-haspopup="dialog" aria-label={`Notifications, ${unread === 0 ? "nothing new" : `${unread} new`}`} onClick={() => setOpen(true)}>
        <Icon name="bell" />
        {unread > 0 && <span className="num absolute -right-0.5 -top-0.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-primary px-1 text-[11px] font-bold text-primaryOn" aria-hidden="true">{unread > 9 ? "9+" : unread}</span>}
      </button>
      {open && <List items={items} unread={unread} failed={failed} onReadAll={readAll} onClose={() => setOpen(false)} />}
    </>
  );
}

function List({ items, unread, failed, onReadAll, onClose }: { items: BellItem[]; unread: number; failed: boolean; onReadAll: () => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => dialog.current?.showModal(), []);
  const groups = [["New", items.filter((i) => i.unread)], ["Earlier", items.filter((i) => !i.unread)]] as const;
  return (
    <dialog ref={dialog} aria-label="Notifications" className="bell glass-overlay" onClose={onClose} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="flex min-h-11 items-center gap-2">
        <h2 className="mr-auto font-semibold">Notifications</h2>
        {unread > 0 && <button type="button" className="btn btn-text" onClick={onReadAll}>Mark all read</button>}
        <button type="button" className="round -mr-2" aria-label="Close" onClick={onClose}><Icon name="close" /></button>
      </div>
      {failed && <p role="alert" className="text-small text-danger">Couldn't load your budget alerts. Check your connection.</p>}
      {items.length === 0 && !failed ? (
        <div className="flex flex-col items-center gap-1.5 px-2 py-6 text-center">
          <b className="font-semibold">You're all caught up</b>
          <p className="text-small text-text2">Task reminders show here, and so does a category that reaches 80% or 100% of its limit.</p>
        </div>
      ) : groups.map(([name, list]) => list.length > 0 && (
        <section key={name} aria-label={name} className="flex flex-col gap-0.5">
          <h3 className="px-1 pb-1 text-caption font-semibold text-text2">{name}</h3>
          <ul className="flex flex-col gap-0.5">
            {list.map((i) => (
              <li key={i.key}>
                <button type="button" onClick={() => { onClose(); i.open(); }} className={`flex w-full cursor-pointer items-center gap-3 rounded-[14px] px-2.5 py-2 text-left ${i.unread ? "bg-(--pill)" : ""}`}>
                  <span className="grid size-9 flex-none place-items-center rounded-[12px]" style={{ background: LOOK[i.tone].bg, color: LOOK[i.tone].color }}><Icon name={LOOK[i.tone].icon} size={18} /></span>
                  <span className="flex min-w-0 flex-1 flex-col"><span className={`wrap-anywhere line-clamp-2 text-small ${i.unread ? "font-bold" : "font-medium"}`}>{i.title}</span><span className={`text-caption text-text2 ${i.tone === "task" ? "" : "amt"}`}>{i.detail}</span></span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <Link to="/settings/prefs" className="link inline-flex min-h-11 items-center self-start text-small" onClick={onClose}>Quiet hours and browser notifications</Link>
    </dialog>
  );
}
