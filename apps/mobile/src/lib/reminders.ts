import type { Task } from "@financetask/api";
import { addDays, clock, dueParts, errorText, fromLocalDateTime, isQuiet, reminderAt, toLocalDate, weekdayDate, type QuietHours } from "@financetask/core";
import * as Notifications from "expo-notifications";
import { hideAmounts, setRemindersOn } from "./prefs";

const CHANNEL = "tasks";
/** Android keeps a limited number; the next ones are planned whenever the app opens. */
const MOST = 60;

export interface Planned { id: string; at: Date; title: string; body: string }
/** The reminders still to come. One that falls in quiet hours comes when they end. */
export function plan(tasks: Task[], zone: string, quiet: QuietHours | null, now: Date, hidden = false): Planned[] {
  return tasks.flatMap((t): Planned[] => {
    if (t.status !== "todo" && t.status !== "in_progress") return [];
    const iso = reminderAt(t, zone);
    if (!iso || Date.parse(iso) <= now.getTime()) return [];
    let at = new Date(iso);
    if (quiet && isQuiet(quiet, at, zone) && !(quiet.urgent && t.priority === "urgent")) {
      const day = toLocalDate(at, zone), end = fromLocalDateTime(day, quiet.until, zone);
      at = new Date(Date.parse(end) > at.getTime() ? end : fromLocalDateTime(addDays(day, 1), quiet.until, zone));
    }
    const { date, time } = dueParts(t.dueAt, zone);
    return [{ id: t.id, at, title: hidden ? hideAmounts(t.title) : t.title, body: `Due ${date ? weekdayDate(date) : ""}${time ? `, ${clock(t.dueAt!, zone)}` : ""}` }];
  }).sort((a, b) => a.at.getTime() - b.at.getTime()).slice(0, MOST);
}

let last = Promise.resolve();
/** Replaces everything that was planned. One at a time, so two changes in a row can't leave both sets. */
export function planReminders(list: Planned[]): Promise<void> {
  last = last.catch(() => undefined).then(async () => {
    await Notifications.cancelAllScheduledNotificationsAsync();
    for (const p of list) await Notifications.scheduleNotificationAsync({
      identifier: `task-${p.id}`,
      content: { title: p.title, body: p.body, data: { open: "tasks" } },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: p.at, channelId: CHANNEL },
    });
  });
  return last;
}

/** Asks Android for permission. Says what went wrong, or null. */
export async function allowReminders(): Promise<string | null> {
  try {
    await Notifications.setNotificationChannelAsync(CHANNEL, { name: "Task reminders", importance: Notifications.AndroidImportance.HIGH, lockscreenVisibility: Notifications.AndroidNotificationVisibility.PRIVATE });
    return (await Notifications.requestPermissionsAsync()).granted ? null : "Android doesn't allow notifications for FinanceTask. Turn them on in the phone's settings, under Apps.";
  } catch (e) { return errorText(e, "Couldn't turn them on."); }
}

/** Asks Android and switches them on. Says what went wrong, or null. */
export async function turnOnReminders(): Promise<string | null> {
  const wrong = await allowReminders();
  if (!wrong) setRemindersOn(true);
  return wrong;
}

/** While the app is open a reminder still comes up. */
export const showWhileOpen = () => Notifications.setNotificationHandler({ handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }) });
/** The library also reports a shared text or any other launch that carries data; only our own reminders count. */
const ours = (r: Notifications.NotificationResponse | null) => Boolean(r?.notification.request.identifier?.startsWith("task-"));
/** Someone tapped a reminder, also the one that started the app. */
export function onReminderTap(run: () => void): () => void {
  const first = Notifications.getLastNotificationResponse();
  if (ours(first)) { Notifications.clearLastNotificationResponse(); run(); }
  const sub = Notifications.addNotificationResponseReceivedListener((r) => { if (!ours(r)) return; Notifications.clearLastNotificationResponse(); run(); });
  return () => sub.remove();
}
