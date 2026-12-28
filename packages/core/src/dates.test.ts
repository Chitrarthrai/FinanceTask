import { describe, it, expect } from "vitest";
import {
  toLocalDate, daysInMonth, daysRemainingInclusive, monthOf, monthRange,
  addMonthsClamped, lastNMonths,
} from "./dates";

describe("dates", () => {
  it("toLocalDate uses the given time zone", () => {
    expect(toLocalDate(new Date("2025-12-31T19:00:00Z"), "Asia/Kolkata")).toBe("2026-01-01");
    expect(toLocalDate(new Date("2025-12-31T19:00:00Z"), "UTC")).toBe("2025-12-31");
  });
  it("daysRemainingInclusive", () => {
    expect(daysRemainingInclusive("2026-12-21")).toBe(11);
    expect(daysRemainingInclusive("2026-12-31")).toBe(1);
  });
  it("daysInMonth", () => {
    expect(daysInMonth("2028-02-10")).toBe(29);
    expect(daysInMonth("2026-02-10")).toBe(28);
  });
  it("monthOf / monthRange", () => {
    expect(monthOf("2026-12-21")).toBe("2026-12");
    expect(monthRange("2026-02")).toEqual({ start: "2026-02-01", end: "2026-02-28" });
  });
  it("addMonthsClamped", () => {
    expect([1, 2, 3].map((n) => addMonthsClamped("2026-01-31", n))).toEqual(["2026-02-28", "2026-03-31", "2026-04-30"]);
    expect(addMonthsClamped("2026-03-15", -3)).toBe("2025-12-15");
    expect(addMonthsClamped("2026-12-31", 2)).toBe("2027-02-28");
  });
  it("lastNMonths", () => {
    expect(new Set(lastNMonths("2026-12-31", 12)).size).toBe(12);
    expect(lastNMonths("2026-12-31", 12)[0]).toBe("2026-01");
    expect(lastNMonths("2026-03-31", 3)).toEqual(["2026-01", "2026-02", "2026-03"]);
  });
  it("throws RangeError on malformed input", () => {
    expect(() => daysInMonth("2026-13-01")).toThrow(RangeError);
    expect(() => monthOf("26-1-1")).toThrow(RangeError);
    expect(() => daysRemainingInclusive("2026-02-30")).toThrow(RangeError);
    expect(() => monthRange("2026-13")).toThrow(RangeError);
    expect(() => addMonthsClamped("bad", 1)).toThrow(RangeError);
    expect(() => lastNMonths("2026-1-1", 2)).toThrow(RangeError);
  });
});
