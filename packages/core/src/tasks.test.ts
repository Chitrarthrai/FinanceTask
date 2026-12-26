import { describe, expect, it } from "vitest";
import { fromLocalDateTime, isDueDate } from "./dates";
import { dueLabel } from "./labels";
import { calendarDays, dueParts, dueText, groupTasks, matchesDue, NO_TIME, toDue } from "./tasks";

const tz = "Asia/Kolkata", today = "2026-12-21";
const at = (date: string, time?: string) => toDue(date, time, tz)!;
const t = (id: string, dueAt: string | null) => ({ id, dueAt });

describe("due dates", () => {
  it("a day without a time stays a day, and never shows 11:59 PM", () => {
    const due = at("2026-12-25");
    expect(dueParts(due, tz)).toEqual({ date: "2026-12-25", time: "" });
    expect(dueText(due, tz, today)).toBe("Fri 25 Dec");
    expect(dueLabel(due, tz, today)).toBe("Fri, 25 Dec");
    expect(dueLabel(at(today), tz, today)).toBe("Today");
    expect(NO_TIME).toBe("23:59");
  });
  it("reads as the board does", () => {
    expect(dueParts(null, tz)).toEqual({ date: "", time: "" });
    expect(toDue("", "09:00", tz)).toBeNull();
    expect(dueText(null, tz, today)).toBe("Someday");
    expect(dueText(at(today, "18:00"), tz, today)).toBe("6:00 PM");
    expect(dueText(at(today), tz, today)).toBe("Today");
    expect(dueText(at("2026-12-19", "17:00"), tz, today)).toBe("Sat 19 Dec · 2 days late");
    expect(dueText(at("2026-12-20"), tz, today)).toBe("Sun 20 Dec · 1 day late");
    expect(dueText(at("2026-12-23", "10:00"), tz, today)).toBe("Wed 23 Dec · 10:00 AM");
    expect(dueText(at("2027-01-05"), tz, today)).toBe("Tue 5 Jan 2027");
  });
});

it("groups by the user's day, soonest first", () => {
  // 19:00 UTC on the 20th is already the 21st in India.
  const g = groupTasks([t("none", null), t("late", at("2026-12-19")), t("b", at(today, "18:00")), t("a", "2026-12-20T19:00:00Z"), t("next", at("2026-12-22", "00:10"))], tz, today);
  expect(Object.fromEntries(Object.entries(g).map(([k, v]) => [k, v.map((x) => x.id)]))).toEqual({ overdue: ["late"], today: ["a", "b"], upcoming: ["next"], none: ["none"] });
});

it("filters by when it is due; a week is today and the six days after", () => {
  const on = (d: string) => at(d);
  expect(matchesDue(on("2026-12-20"), "overdue", tz, today)).toBe(true);
  expect(matchesDue(on(today), "overdue", tz, today)).toBe(false);
  expect(matchesDue(on(today), "today", tz, today)).toBe(true);
  expect(matchesDue(on("2026-12-27"), "week", tz, today)).toBe(true);
  expect(matchesDue(on("2026-12-28"), "week", tz, today)).toBe(false);
  expect(matchesDue(on("2026-12-20"), "week", tz, today)).toBe(false);
  expect(matchesDue(null, "none", tz, today)).toBe(true);
  expect(matchesDue(null, "today", tz, today)).toBe(false);
  expect(matchesDue(null, "", tz, today)).toBe(true);
});

it("a calendar page is whole weeks around the month", () => {
  const dec = calendarDays("2026-12");
  expect([dec[0], dec.at(-1), dec.length]).toEqual(["2026-11-30", "2027-01-03", 35]);
  expect(calendarDays("2027-02").length).toBe(28); // starts on a Monday and ends on a Sunday
  expect(calendarDays("2026-12", 0)[0]).toBe("2026-11-29");
});
it("a mistyped year is refused, and one that got stored still shows", () => {
  expect(["0202-01-05", "0027-01-05", "1999-12-31", "2101-01-01", "12027-01-05", "2026-02-30", ""].map(isDueDate)).toEqual(Array(7).fill(false));
  expect(isDueDate("2027-01-05")).toBe(true);
  const stored = fromLocalDateTime("0202-01-05", "10:00", "Asia/Kolkata");
  expect(dueText(stored, "Asia/Kolkata", "2026-12-26")).toMatch(/days late$/);
  expect(groupTasks([{ dueAt: stored }], "Asia/Kolkata", "2026-12-26").overdue).toHaveLength(1);
});
