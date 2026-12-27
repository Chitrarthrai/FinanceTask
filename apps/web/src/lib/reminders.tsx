import { statusOf, useAlerts, useApiClient, useProfile, useReadAlerts, useTasks, useUpdateTask, type LimitAlert, type Task } from "@financetask/api";
import { addDays, clock, dueText, errorText, formatMoneyShort, fromLocalDateTime, isQuiet, monthName, MORNING, remindersDue, toLocalDate, weekdayDate, type CurrencyCode, type Reminder } from "@financetask/core";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { ReminderCard } from "../ui/ReminderCard";
import { notice } from "./notices";
import { startPush } from "./push";
import { useTaskEdits } from "./taskEdits";
import { useUndo } from "./undo";

const KEY = "financetask.reminders", LOOK = 15_000, HOUR = 3_600_000;
/** How long the bell lists a reminder. */
const LISTED = 7 * 24 * HOUR;

interface Mark { seen?: boolean; /** The browser has shown its own message. */ told?: boolean; until?: string; at: number }
type Marks = Record<string, Mark>;
function read(): Marks {
  try {
    const all = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Marks;
    return Object.fromEntries(Object.entries(all).filter(([, m]) => m && Date.now() - m.at < 40 * 24 * HOUR));
  } catch { return {}; }
}

export interface BellItem { key: string; title: string; detail: string; unread: boolean; tone: "task" | "warn" | "over"; when: number; open: () => void }
interface Bell { items: BellItem[]; unread: number; readAll: () => void; failed: boolean }
const Context = createContext<Bell>({ items: [], unread: 0, readAll: () => {}, failed: false });
export const useBell = () => useContext(Context);

export const alertTitle = (a: LimitAlert) => `${a.name} ${a.level === 80 ? "passed 80% of its limit" : a.spent > a.limit ? "went over its limit" : "reached its limit"}`;

/** Task reminders and limit alerts: the bell's list, and the card that comes up by itself while the app is open. */
export function RemindersProvider({ children }: { children: ReactNode }) {
  const me = useProfile().data;
  const tasks = useTasks().data, alerts = useAlerts();
  const { shown } = useTaskEdits();
  const { mutateAsync: update, isPending } = useUpdateTask();
  const { mutate: readAlerts } = useReadAlerts();
  const client = useApiClient(), own = me !== undefined && !me.isDemo;
  useEffect(() => { if (own) void startPush(client); }, [own, client]);
  const undo = useUndo();
  const navigate = useNavigate();
  const [now, setNow] = useState(() => new Date());
  const [opened] = useState(() => Date.now());
  const [marks, setMarks] = useState(read);
  const [failed, setFailed] = useState<string | null>(null);
  const zone = me?.timezone ?? "Asia/Kolkata", quiet = me?.quietHours ?? null, currency = (me?.currency ?? "INR") as CurrencyCode;

  useEffect(() => {
    const look = () => setNow(new Date());
    const timer = setInterval(look, LOOK);
    const other = (e: StorageEvent) => { if (e.key === KEY) setMarks(read()); };
    document.addEventListener("visibilitychange", look);
    window.addEventListener("storage", other);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", look); window.removeEventListener("storage", other); };
  }, []);
  const mark = useCallback((keys: string[], m: Omit<Mark, "at">) => {
    if (keys.length === 0) return;
    const next = { ...read(), ...Object.fromEntries(keys.map((k) => [k, { ...read()[k], ...m, at: Date.now() }])) };
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* lasts until the page is closed */ }
    setMarks(next);
  }, []);

  const due = useMemo(() => remindersDue((tasks ?? []).map(shown), zone, now, new Date(now.getTime() - LISTED)), [tasks, shown, zone, now]);
  const asleep = (r: Reminder<Task>) => { const until = marks[r.key]?.until; return until !== undefined && Date.parse(until) > now.getTime(); };
  const waiting = (r: Reminder<Task>) => !marks[r.key]?.seen && !asleep(r);

  // Alerts that were there when the page opened only wait in the bell; ones that arrive now come up.
  const [known, setKnown] = useState<Set<string> | null>(null);
  if (known === null && alerts.data) setKnown(new Set(alerts.data.map((a) => a.id)));

  // An old one doesn't greet you: it comes up if it is an hour old at most, or came while this page was open. One you snoozed was asked for.
  const comesUp = (r: Reminder<Task>) => { const until = marks[r.key]?.until; return waiting(r) && (until !== undefined || Date.parse(r.at) >= opened - HOUR); };
  const hush = isQuiet(quiet, now, zone);
  const reminder = me && due.find((r) => comesUp(r) && (!hush || (quiet?.urgent && r.task.priority === "urgent")));
  const alert = !reminder && !hush && known ? alerts.data?.find((a) => !a.read && !known.has(a.id)) : undefined;

  const today = toLocalDate(now, zone);
  const dueLine = (t: Task) => { const text = dueText(t.dueAt, zone, today); return text === "Today" ? "Due today" : /^\d/.test(text) ? `Due at ${text}` : `Due ${text}`; };
  const title = reminder ? reminder.task.title : alert && alertTitle(alert), line = reminder ? dueLine(reminder.task) : "Open FinanceTask to see it";
  const tag = reminder?.key ?? alert?.id;
  const told = tag ? marks[tag]?.told : true;
  const sending = useRef<string>(undefined);
  useEffect(() => {
    if (!tag || !title || told || !document.hidden || sending.current === tag) return;
    sending.current = tag;
    mark([tag], { told: true });
    void notice(title, line, tag);
  }, [tag, title, line, told, mark, now]);

  const at = (ms: number) => { const iso = new Date(ms).toISOString(), day = toLocalDate(new Date(ms), zone); return day === today ? clock(iso, zone) : weekdayDate(day); };
  const items: BellItem[] = [
    ...due.map((r) => ({
      key: r.key, title: r.task.title, unread: waiting(r), tone: "task" as const, when: Date.parse(r.at),
      detail: `Task reminder · ${dueLine(r.task)}${asleep(r) ? ` · snoozed until ${at(Date.parse(marks[r.key].until!))}` : ""}`,
      open: () => { mark([r.key], { seen: true }); void navigate("/tasks", { state: { openTask: r.task.id } }); },
    })),
    ...(alerts.data ?? []).map((a) => ({
      key: a.id, title: alertTitle(a), unread: !a.read, tone: a.level === 80 ? "warn" as const : "over" as const, when: Date.parse(a.at),
      detail: `Was ${formatMoneyShort(a.spent, currency)} of ${formatMoneyShort(a.limit, currency)}${a.month === today.slice(0, 7) ? "" : ` for ${monthName(a.month)}`} · ${at(Date.parse(a.at))}`,
      open: () => { if (!a.read) readAlerts([a.id]); void navigate(a.month === today.slice(0, 7) ? "/categories" : `/categories?month=${a.month}`); },
    })),
  ].sort((a, b) => b.when - a.when);
  const bell: Bell = {
    items, unread: items.filter((i) => i.unread).length, failed: alerts.isError && !alerts.data,
    readAll: () => { mark(due.filter(waiting).map((r) => r.key), { seen: true }); const ids = (alerts.data ?? []).filter((a) => !a.read).map((a) => a.id); if (ids.length) readAlerts(ids); },
  };

  const done = async (r: Reminder<Task>) => {
    setFailed(null);
    try {
      await update({ id: r.task.id, patch: { status: "done" } });
      undo.offer({ title: `Done: “${r.task.title}”`, detail: r.task.repeat === "none" ? "It's off your list" : "The next one is on your list", run: async () => { await update({ id: r.task.id, patch: statusOf(r.task) }); mark([r.key], { seen: true }); } });
    } catch (e) { setFailed(`Not saved. ${errorText(e, "Check your connection and try again.")}`); }
  };
  const snooze = (r: Reminder<Task>, until: string) => mark([r.key], { until, told: false, seen: false });

  return (
    <Context.Provider value={bell}>
      {children}
      {reminder ? (
        <ReminderCard key={reminder.key} icon="tasks" title={reminder.task.title} detail={dueLine(reminder.task)} failed={failed} onOpen={() => items.find((i) => i.key === reminder.key)?.open()} onClose={() => { setFailed(null); mark([reminder.key], { seen: true }); }}
          actions={[
            { label: "Done", main: true, busy: isPending, run: () => void done(reminder) },
            { label: "Snooze 1 hour", run: () => snooze(reminder, new Date(now.getTime() + HOUR).toISOString()) },
            { label: "Tomorrow", about: "Remind me tomorrow at 9:00 AM", run: () => snooze(reminder, fromLocalDateTime(addDays(today, 1), MORNING, zone)) },
          ]} />
      ) : alert && (
        <ReminderCard key={alert.id} icon="warn" title={alertTitle(alert)} detail={items.find((i) => i.key === alert.id)?.detail ?? ""} money onClose={() => readAlerts([alert.id])}
          actions={[{ label: "See categories", main: true, run: () => items.find((i) => i.key === alert.id)?.open() }]} />
      )}
    </Context.Provider>
  );
}
