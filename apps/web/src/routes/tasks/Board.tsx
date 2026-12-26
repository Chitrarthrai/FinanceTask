import type { Task } from "@financetask/api";
import { useRef, useState } from "react";
import { Icon } from "../../ui/Icon";
import { COLUMNS, isOpen, PriorityTag, reasonOf, Repeats, when, type Actions, type Status, type Zone } from "./parts";

const EMPTY: Record<Status, [string, string]> = {
  todo: ["Nothing to do yet", "Add the next thing you have to do."],
  in_progress: ["Nothing in progress", "Move a task here when you start it."],
  done: ["Nothing done yet", "Finished tasks land here, and stay for 30 days."],
  not_done: ["Nothing here", "For what you decided not to do, with the reason."],
};

/** Four columns. Drag a card, or use its "Move to" menu: that one also works by keyboard and touch. */
export function Board({ tasks, all, zone, on, selected, onAdd, filtered }: { tasks: Task[]; /** Unfiltered, to find what a task was rescheduled to. */ all: Task[]; zone: Zone; on: Actions; selected?: string; onAdd: () => void; filtered: boolean }) {
  const [drag, setDrag] = useState<Task | null>(null);
  const [over, setOver] = useState<Status | null>(null);
  const columns = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState<Status>("todo"); // phone: the column in view
  const closedAt = (t: Task) => Date.parse(t.completedAt ?? t.updatedAt);
  const inColumn = (s: Status) => {
    const list = tasks.filter((t) => t.status === s);
    return s === "done" || s === "not_done" ? list.sort((a, b) => closedAt(b) - closedAt(a)) : list;
  };
  const drop = (to: Status) => {
    if (drag && drag.status !== to) on.move(drag, to);
    setDrag(null); setOver(null);
  };
  return (
    <>
      <div className="strip -mx-4 flex gap-2 px-4 lg:hidden" role="group" aria-label="Columns">
        {COLUMNS.map(([s, name], i) => <button key={s} type="button" className="chip flex-none" aria-pressed={near === s} onClick={() => { setNear(s); const c = columns.current!; c.scrollTo({ left: (c.children[i] as HTMLElement).offsetLeft - c.offsetLeft - 16, behavior: "smooth" }); }}>{name} · {inColumn(s).length}</button>)}
      </div>
      <div
        ref={columns} className="max-lg:-mx-4 max-lg:flex max-lg:snap-x max-lg:snap-mandatory max-lg:gap-3 max-lg:overflow-x-auto max-lg:px-4 max-lg:pb-2 grid grid-cols-4 items-start gap-[18px]"
        onScroll={(e) => { const c = e.currentTarget, w = (c.children[0] as HTMLElement).offsetWidth + 12; if (c.scrollWidth > c.clientWidth) setNear(COLUMNS[Math.min(3, Math.round(c.scrollLeft / w))][0]); }}
      >
        {COLUMNS.map(([s, name, tone]) => {
          const list = inColumn(s);
          return (
            <section
              key={s} aria-label={name} className={`glass relative flex min-w-0 flex-col gap-2.5 p-4 lg:min-h-[420px] max-lg:w-[310px] max-lg:flex-none max-lg:snap-center ${over === s ? "outline-2 outline-dashed outline-primary" : ""}`}
              onDragOver={(e) => { if (drag) { e.preventDefault(); setOver(s); } }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(null); }} onDrop={(e) => { e.preventDefault(); drop(s); }}
            >
              <h2 className="flex min-h-8 items-center gap-2 text-small font-semibold"><span className="size-2 rounded-full" style={{ background: tone }} aria-hidden="true" />{name}<span className="num ml-auto text-caption text-text2">{list.length}</span></h2>
              {list.map((t) => (
                <article
                  key={t.id} data-task={t.id} draggable onDragStart={(e) => { e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", t.title); setDrag(t); }} onDragEnd={() => { setDrag(null); setOver(null); }}
                  className={`relative rounded-[18px] border bg-(--fill-raised) lg:cursor-grab ${selected === t.id ? "border-primary" : "border-borderStrong/50"} ${drag?.id === t.id ? "border-dashed opacity-40" : ""}`}
                >
                  <button type="button" className="flex w-full cursor-pointer flex-col gap-2 rounded-[18px] p-3.5 pr-11 text-left" onClick={() => on.open(t)}>
                    <span className={`wrap-anywhere text-small font-semibold ${s === "done" ? "text-text2 line-through" : ""}`}>{t.title}</span>
                    {s === "not_done" && <span className="wrap-anywhere rounded-[10px] bg-(--track) px-2 py-1.5 text-caption">{reasonOf(t, all.find((x) => x.followsId === t.id), zone)}</span>}
                    <span className="-mr-7 flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5"><span className={`text-caption ${isOpen(t) && when(t, zone).startsWith("Overdue") ? "text-danger" : "text-text2"}`}>{when(t, zone)} <Repeats t={t} /></span><PriorityTag p={t.priority} /></span>
                  </button>
                  <span className="round absolute right-0 top-0 text-text2 focus-within:outline-2 focus-within:outline-(--focus)">
                    <Icon name="move" size={16} />
                    <select aria-label={`Move “${t.title}” to`} title="Move to…" className="absolute inset-0 cursor-pointer text-[16px] opacity-0" disabled={on.busy(t.id)} value={s} onChange={(e) => on.move(t, e.target.value as Status)}>
                      {COLUMNS.map(([v, l]) => <option key={v} value={v}>{l}{v === s ? " (now)" : v === "not_done" ? "…" : ""}</option>)}
                    </select>
                  </span>
                </article>
              ))}
              {over === s && drag && drag.status !== s ? <p className="grid min-h-[76px] place-items-center rounded-[18px] border-2 border-dashed border-primary text-small font-semibold text-primary">Drop here</p>
                : list.length === 0 && (
                  <div className="flex flex-col items-start gap-1 rounded-[18px] border border-dashed border-borderStrong p-3.5">
                    {filtered ? <p className="text-caption text-text2">Nothing here matches.</p> : <><b className="text-small font-semibold">{EMPTY[s][0]}</b><p className="text-caption text-text2">{EMPTY[s][1]}</p>{s === "todo" && <button type="button" className="btn btn-text -ml-3" onClick={onAdd}>+ Add a task</button>}</>}
                  </div>
                )}
            </section>
          );
        })}
      </div>
    </>
  );
}
