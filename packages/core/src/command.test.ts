import { describe, expect, it } from "vitest";
import { parseQuickAdd } from "./command";
import { moodOf } from "./mood";
import type { TimelineDay } from "./timeline";

describe("parseQuickAdd", () => {
  it("reads an amount and a title", () => {
    expect(parseQuickAdd("spent 250 on zomato")).toEqual({ amount: 25000, title: "Zomato" });
    expect(parseQuickAdd("Paid ₹1,250.50 for new shoes ")).toEqual({ amount: 125050, title: "New shoes" });
    expect(parseQuickAdd("add rs 40 to chai")).toEqual({ amount: 4000, title: "Chai" });
  });
  it("is not fooled by plain text, zero or half-typed input", () => {
    expect(["go to reports", "spent 250", "spent 0 on tea", "spent on tea", ""].map(parseQuickAdd)).toEqual([null, null, null, null, null]);
  });
});

describe("moodOf", () => {
  const days = (spent: number[]): TimelineDay[] => spent.map((s, i) => ({ date: `2026-12-0${i + 1}`, spent: s, allowance: 100 }));
  it("follows the hero when money is tight", () => {
    expect((["warm", "over", "exhausted"] as const).map((s) => moodOf(s, days([1, 1, 1, 1]), "2026-12-04"))).toEqual(["warm", "over", "exhausted"]);
  });
  it("is a streak after three closed days under budget, not counting today", () => {
    expect(moodOf("normal", days([500, 1, 1, 1, 0]), "2026-12-05")).toBe("streak");
    expect(moodOf("normal", days([1, 500, 1, 1, 0]), "2026-12-05")).toBe("calm");
    expect(moodOf("setup", days([1, 1, 1, 1]), "2026-12-04")).toBe("calm");
  });
});
