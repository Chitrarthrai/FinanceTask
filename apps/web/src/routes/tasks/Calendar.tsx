import type { Task } from "@financetask/api";
import { calendarDays, dueParts, longDate, monthTitle, shiftMonth, weekdayDate, type LocalDate } from "@financetask/core";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Icon } from "../../ui/Icon";
import { isOpen, PRIORITY_TONE, TaskRow, type Actions, type Zone } from "./parts";

const tone = (t: Task, day: LocalDate, today: LocalDate) => (t.status === "done" ? "var(--color-success)" : t.status === "not_done" ? "var(--color-text2)" : day < today ? "var(--color-danger)" : PRIORITY_TONE[t.priority]);

/** A month of due dates. On a phone a day shows dots, and its tasks are listed below. */
export function Calendar({ tasks, month, weekStart, wide, zone, on, selected, loading, picked, onPick: setPicked, onMonth, onAdd }: { tasks: Task[]; /** This month's tasks aren't here yet. */ loading: boolean; picked?: LocalDate; onPick: (d: LocalDate) => void; month: string; weekStart: 0 | 1; wide: boolean; zone: Zone; on: Actions; selected?: string; onMonth: (m: string) => void; onAdd: (day: LocalDate) => void }) {
  const thisMonth = zone.today.slice(0, 7);
  // "3 more" opens the day below the calendar, which may be off the screen.
  const [asked, setAsked] = useState(0);
  const below = useRef<HTMLElement>(null);
  useEffect(() => { if (asked) { below.current?.focus({ preventScroll: true }); below.current?.scrollIntoView?.({ block: "nearest" }); } }, [asked]);
  const day = picked?.slice(0, 7) === month ? picked : month === thisMonth ? zone.today : `${month}-01`;
  const byDay = new Map<string, Task[]>();
  for (const t of tasks) { const { date } = dueParts(t.dueAt, zone.timeZone); if (date) byDay.set(date, [...(byDay.get(date) ?? []), t]); }
  const days = calendarDays(month, weekStart);
  const chosen = byDay.get(day) ?? [];
  const none = !loading && days.every((d) => d.slice(0, 7) !== month || !byDay.has(d));
  return (
    <div className="flex min-w-0 flex-col gap-3.5">
      <section className="glass p-3.5 lg:p-[18px]" aria-label="Calendar">
        <div className="mb-2 flex items-center gap-1">
          <h2 aria-live="polite" className="mr-auto pl-1 font-semibold">{monthTitle(month)}</h2>
          <button type="button" className="round" aria-label={`Previous month, ${monthTitle(shiftMonth(month, -1))}`} onClick={() => onMonth(shiftMonth(month, -1))}><Icon name="back" /></button>
          <button type="button" className="btn btn-text text-text!" onClick={() => { onMonth(thisMonth); setPicked(zone.today); }}>Today</button>
          <button type="button" className="round" aria-label={`Next month, ${monthTitle(shiftMonth(month, 1))}`} onClick={() => onMonth(shiftMonth(month, 1))}><Icon name="next" /></button>
        </div>
        <div className="grid grid-cols-7 gap-1 lg:gap-1.5">
          {days.slice(0, 7).map((d) => <span key={d} className="pb-1 text-caption text-text2 max-lg:text-center lg:pl-2">{weekdayDate(d).slice(0, wide ? 3 : 2)}</span>)}
          {days.map((d) => {
            const list = byDay.get(d) ?? [], outside = d.slice(0, 7) !== month, today = d === zone.today;
            const n = Number(d.slice(8));
            const count = loading ? "loading" : `${list.length} ${list.length === 1 ? "task" : "tasks"}`;
            if (!wide) return (
              <button key={d} type="button" aria-label={`${longDate(d)}, ${count}`} aria-pressed={d === day} aria-current={today ? "date" : undefined} onClick={() => { if (outside) onMonth(d.slice(0, 7)); setPicked(d); }} className={`num relative grid h-11 cursor-pointer place-items-center rounded-[14px] text-small font-semibold ${d === day ? "bg-primary text-primaryOn" : today ? "bg-(--pill)" : ""} ${outside && d !== day ? "font-normal! text-text2" : ""}`}>
                {n}
                <span className="absolute bottom-1 flex gap-0.5" aria-hidden="true">{list.slice(0, 3).map((t) => <i key={t.id} className="size-[5px] rounded-full" style={{ background: d === day ? "currentColor" : tone(t, d, zone.today) }} />)}</span>
              </button>
            );
            return (
              <div key={d} className={`group relative flex min-h-[100px] min-w-0 flex-col gap-1 rounded-[14px] border p-2 focus-within:border-primary hover:border-primary ${today ? "border-primary/40 bg-(--pill)" : outside ? "border-dashed border-border" : "border-border"}`}>
                <span className={`num text-[13px] ${outside ? "text-text2" : "font-semibold"}`} aria-current={today ? "date" : undefined}><span className="sr-only">{longDate(d)}, {count}</span><span aria-hidden="true">{n}</span></span>
                {list.slice(0, list.length > 3 ? 2 : 3).map((t) => (
                  <button key={t.id} type="button" data-task={t.id} onClick={() => on.open(t)} title={t.title} style={{ "--tone": tone(t, d, zone.today) } as CSSProperties} className={`w-full cursor-pointer truncate rounded-md border-l-[3px] border-(--tone) bg-(--tone)/15 px-1.5 py-1 text-left text-[12px] text-text ${selected === t.id ? "outline-2 outline-primary" : ""} ${isOpen(t) ? "" : "line-through"}`}>{t.title}{t.status === "done" && <span className="sr-only">, done</span>}</button>
                ))}
                {list.length > 3 && <button type="button" className="cursor-pointer px-1.5 text-left text-[12px] text-text2 underline" onClick={() => { setPicked(d); setAsked(asked + 1); }}>{list.length - 2} more</button>}
                <button type="button" aria-label={`Add a task on ${longDate(d)}`} onClick={() => onAdd(d)} className="absolute right-1 top-1 grid size-6 cursor-pointer place-items-center rounded-full bg-primary text-primaryOn opacity-0 focus-visible:opacity-100 group-hover:opacity-100"><Icon name="plus" size={14} /></button>
              </div>
            );
          })}
        </div>
      </section>
      {(!wide || picked) && (
        <section ref={below} tabIndex={-1} className="glass px-4 pb-2 pt-3 outline-none" aria-label={longDate(day)}>
          <h3 className="flex min-h-9 items-center justify-between gap-3 border-b border-border text-small font-semibold">{weekdayDate(day)}<span className="text-caption font-normal text-text2">{loading ? "Loading…" : `${chosen.length} ${chosen.length === 1 ? "task" : "tasks"}`}</span></h3>
          {chosen.map((t) => <TaskRow key={t.id} t={t} zone={zone} on={on} busy={on.busy(t.id)} />)}
          <button type="button" className="btn btn-text -ml-3" onClick={() => onAdd(day)}>+ Add a task for {weekdayDate(day)}</button>
        </section>
      )}
      {none && <p role="status" className="text-small text-text2">Nothing is due in {monthTitle(month)}. Tasks with a date show on their day.</p>}
    </div>
  );
}
