import type { Task } from "@financetask/api";
import { addDays, dueParts, groupTasks, toLocalDate } from "@financetask/core";
import { isOpen, TaskRow, type Actions, type Zone } from "./parts";

const GROUPS = [["overdue", "Overdue"], ["today", "Today"], ["upcoming", "Upcoming"], ["none", "No date"]] as const;

/** Open tasks by urgency. What was finished today stays under Today, ticked. */
export function List({ tasks, zone, on }: { tasks: Task[]; zone: Zone; on: Actions }) {
  const groups = groupTasks(tasks.filter(isOpen), zone.timeZone, zone.today);
  const doneToday = tasks.filter((t) => t.status === "done" && t.completedAt && toLocalDate(new Date(t.completedAt), zone.timeZone) === zone.today);
  const tomorrow = groups.upcoming.filter((t) => dueParts(t.dueAt, zone.timeZone).date === addDays(zone.today, 1));
  const clear = groups.today.length === 0 && groups.overdue.length === 0 && doneToday.length > 0;
  return (
    <div className="grid items-start gap-[18px] @min-[560px]:grid-cols-2 @min-[1040px]:grid-cols-4">
      {GROUPS.map(([k, name]) => {
        const rows = k === "today" ? [...groups.today, ...doneToday] : groups[k];
        if (rows.length === 0) return null;
        return (
          <section key={k} aria-label={name} className="glass px-4 pb-1.5 pt-3">
            <h2 className={`flex min-h-9 items-center border-b border-border font-mono text-[12px] font-bold uppercase tracking-wide ${k === "overdue" ? "text-danger" : "text-text2"}`}>{name} · {groups[k].length}{k === "today" && doneToday.length > 0 && <span className="ml-auto font-body normal-case tracking-normal">{doneToday.length} done</span>}</h2>
            {rows.map((t) => <TaskRow key={t.id} t={t} zone={zone} on={on} busy={on.busy(t.id)} />)}
            {k === "today" && clear && (
              <p role="status" className="border-t border-border py-3 text-small"><b className="block font-semibold">Everything for today is done</b><span className="text-caption text-text2">{tomorrow.length === 0 ? "Nothing is due tomorrow." : `Tomorrow has ${tomorrow.length} ${tomorrow.length === 1 ? "task" : "tasks"}: ${tomorrow.slice(0, 2).map((t) => t.title).join(", ")}${tomorrow.length > 2 ? "…" : "."}`}</span></p>
            )}
          </section>
        );
      })}
    </div>
  );
}
