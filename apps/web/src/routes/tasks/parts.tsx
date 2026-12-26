import type { Task } from "@financetask/api";
import { dueText, shortDate, toLocalDate, weekdayDate, type LocalDate } from "@financetask/core";
import type { CSSProperties } from "react";
import { Icon } from "../../ui/Icon";

export const PRIORITIES = ["low", "medium", "high", "urgent"] as const;
export const PRIORITY_NAME = { low: "Low", medium: "Medium", high: "High", urgent: "Urgent" };
export const PRIORITY_TONE = { low: "var(--color-success)", medium: "var(--color-text2)", high: "var(--color-warning)", urgent: "var(--color-danger)" };
export const COLUMNS = [["todo", "To do", "var(--color-text2)"], ["in_progress", "In progress", "var(--color-primary)"], ["done", "Done", "var(--color-success)"], ["not_done", "Not done", "var(--color-danger)"]] as const;
export type Status = Task["status"];
export const isOpen = (t: Task) => t.status === "todo" || t.status === "in_progress";
export const REPEATS = { none: "Never", daily: "Daily", weekly: "Weekly", monthly: "Monthly", yearly: "Yearly" };

export interface Zone { timeZone: string; today: LocalDate }
export interface Actions {
  open: (t: Task) => void;
  move: (t: Task, to: Status) => void;
  busy: (id: string) => boolean;
}

export const PriorityTag = ({ p }: { p: Task["priority"] }) => <span className="tag uppercase" style={{ "--tone": PRIORITY_TONE[p] } as CSSProperties}>{p}</span>;
export const Repeats = ({ t }: { t: Task }) => (t.repeat === "none" ? null : <span title={`Repeats ${t.repeat}`} className="inline-flex align-middle"><Icon name="repeat" size={14} /><span className="sr-only">Repeats {t.repeat}</span></span>);

/** When a closed task was closed, or what an open one waits for. */
export function when(t: Task, { timeZone, today }: Zone): string {
  if (t.status === "done") {
    const day = toLocalDate(new Date(t.completedAt ?? t.updatedAt), timeZone);
    return day === today ? "Done today" : `Done ${weekdayDate(day)}`;
  }
  if (t.status === "not_done") return t.dueAt ? `Was ${weekdayDate(toLocalDate(new Date(t.dueAt), timeZone))}` : "Had no date";
  const late = t.dueAt && toLocalDate(new Date(t.dueAt), timeZone) < today;
  if (late) return `Overdue · ${weekdayDate(toLocalDate(new Date(t.dueAt!), timeZone))}`;
  const text = dueText(t.dueAt, timeZone, today);
  return t.dueAt && toLocalDate(new Date(t.dueAt), timeZone) === today && text !== "Today" ? `Today · ${text}` : text === "Someday" ? "No date" : text;
}

/** A row with a tick box: finish it, or take that back. */
export function TaskRow({ t, zone, on, busy }: { t: Task; zone: Zone; on: Actions; busy?: boolean }) {
  const open = isOpen(t), done = t.status === "done";
  const text = open ? dueText(t.dueAt, zone.timeZone, zone.today) : when(t, zone);
  return (
    <div data-task={t.id} className="flex min-h-[57px] items-center border-t border-border first:border-t-0">
      <button type="button" className="round -ml-3" aria-pressed={done} aria-label={done ? `Mark “${t.title}” not finished` : `Mark “${t.title}” done`} disabled={busy} onClick={() => on.move(t, done ? "todo" : "done")}>
        <span className={`grid size-[22px] place-items-center rounded-[7px] border-2 ${done ? "border-success text-success" : "border-borderStrong"}`}>{done && <Icon name="check" size={14} />}</span>
      </button>
      <button type="button" className="flex min-h-[52px] min-w-0 flex-1 cursor-pointer items-center gap-3 text-left" onClick={() => on.open(t)}>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className={`wrap-anywhere text-small font-semibold ${open ? "" : "text-text2 line-through ink"}`}>{t.title}</span>
          <span className={`text-caption ${/late$/.test(text) ? "text-danger" : "text-text2"}`}>{text} <Repeats t={t} /></span>
        </span>
        <PriorityTag p={t.priority} />
      </button>
    </div>
  );
}

export const reasonOf = (t: Task, next: Task | undefined, { timeZone }: Zone) =>
  `Reason: ${t.notDoneReason}${next?.dueAt && t.repeat === "none" ? ` · rescheduled to ${shortDate(toLocalDate(new Date(next.dueAt), timeZone))}` : ""}`;
