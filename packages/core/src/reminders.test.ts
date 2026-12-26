import { expect, it } from "vitest";
import { isQuiet, reminderAt, remindersDue, toQuietHours } from "./reminders";
import { toDue } from "./tasks";

const IST = "Asia/Kolkata", at = (iso: string) => new Date(iso);
const task = (over = {}) => ({ id: "a", status: "todo", dueAt: toDue("2026-12-21", "18:00", IST), remindMinutesBefore: 10 as number | null, ...over });

it("reminds before the due time, and in the morning when there is no time", () => {
  expect(reminderAt(task(), IST)).toBe("2026-12-21T12:20:00.000Z");
  const day = { dueAt: toDue("2026-12-21", "", IST) };
  expect(reminderAt(task({ ...day, remindMinutesBefore: 0 }), IST)).toBe("2026-12-21T03:30:00.000Z");
  expect(reminderAt(task({ ...day, remindMinutesBefore: 1440 }), IST)).toBe("2026-12-20T03:30:00.000Z");
  expect(reminderAt(task({ remindMinutesBefore: null }), IST)).toBeNull();
});
it("a day before keeps the hour when the clocks change", () => {
  const due = toDue("2026-03-29", "18:00", "Europe/Berlin");
  expect(reminderAt({ dueAt: due, remindMinutesBefore: 1440 }, "Europe/Berlin")).toBe("2026-03-28T17:00:00.000Z");
});
it("lists what has come, for open tasks only", () => {
  const now = at("2026-12-21T12:20:00Z"), from = at("2026-12-20T00:00:00Z");
  const due = (t: object, n = now) => remindersDue([task(t)], IST, n, from).length;
  expect([due({}), due({}, at("2026-12-21T12:19:59Z")), due({ status: "done" }), due({ dueAt: "2026-12-01T12:00:00Z" })]).toEqual([1, 0, 0, 0]);
});
it("quiet hours run past midnight", () => {
  const q = toQuietHours({ from: "22:30", until: "07:00", urgent: true });
  const quiet = (t: string) => isQuiet(q, at(`2026-12-21T${t}+05:30`), IST);
  expect([quiet("22:29:00"), quiet("22:30:00"), quiet("03:00:00"), quiet("07:00:00")]).toEqual([false, true, true, false]);
  expect(isQuiet({ from: "08:00", until: "08:00", urgent: false }, at("2026-12-21T08:00:00+05:30"), IST)).toBe(false);
  expect(toQuietHours({ from: "25:00", until: "07:00" })).toBeNull();
});
