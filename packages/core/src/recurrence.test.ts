import { describe, expect, it } from "vitest";
import { nextOccurrence } from "./index";

describe("nextOccurrence", () => {
  it("monthly from the 31st does not drift", () => {
    const rule = { frequency: "monthly", anchorDate: "2026-01-31" } as const;
    expect(nextOccurrence(rule, "2026-01-31")).toBe("2026-02-28");
    expect(nextOccurrence(rule, "2026-02-28")).toBe("2026-03-31");
    expect(nextOccurrence(rule, "2026-03-31")).toBe("2026-04-30");
    expect(nextOccurrence(rule, "2026-04-30")).toBe("2026-05-31");
  });
  it("monthly handles leap year and year rollover", () => {
    expect(nextOccurrence({ frequency: "monthly", anchorDate: "2027-12-31" }, "2027-12-31")).toBe("2028-01-31");
    expect(nextOccurrence({ frequency: "monthly", anchorDate: "2027-12-31" }, "2028-01-31")).toBe("2028-02-29");
  });
  it("monthly skips ahead from any later date", () => {
    const rule = { frequency: "monthly", anchorDate: "2026-01-15" } as const;
    expect(nextOccurrence(rule, "2026-06-10")).toBe("2026-06-15");
    expect(nextOccurrence(rule, "2026-06-15")).toBe("2026-07-15");
    expect(nextOccurrence(rule, "2026-06-20")).toBe("2026-07-15");
  });
  it("daily rolls over year end", () => {
    expect(nextOccurrence({ frequency: "daily", anchorDate: "2026-12-01" }, "2026-12-31")).toBe("2027-01-01");
  });
  it("weekly steps 7 days from the anchor grid", () => {
    const rule = { frequency: "weekly", anchorDate: "2026-12-21" } as const;
    expect(nextOccurrence(rule, "2026-12-21")).toBe("2026-12-28");
    expect(nextOccurrence(rule, "2026-12-23")).toBe("2026-12-28");
    expect(nextOccurrence(rule, "2026-12-28")).toBe("2027-01-04");
  });
  it("returns the anchor when after precedes it", () => {
    for (const frequency of ["daily", "weekly", "monthly"] as const)
      expect(nextOccurrence({ frequency, anchorDate: "2026-05-10" }, "2026-01-01")).toBe("2026-05-10");
  });
  it("throws RangeError on malformed dates", () => {
    expect(() => nextOccurrence({ frequency: "daily", anchorDate: "2026-02-30" }, "2026-03-01")).toThrow(RangeError);
    expect(() => nextOccurrence({ frequency: "daily", anchorDate: "2026-02-01" }, "bad")).toThrow(RangeError);
  });
});
