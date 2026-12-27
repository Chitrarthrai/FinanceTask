import { describe, expect, it } from "vitest";
import { armStars, planets, planetSpot, skyStars } from "./galaxy";

const row = (id: string, amount: number, limit: number | null = null) => ({ id, name: id, color: null, amount, limit });

describe("the Milky Way", () => {
  it("puts what is closest to its limit nearest the centre, and makes bigger spending bigger", () => {
    const list = planets([row("rent", 9000), row("food", 7000, 8000), row("fun", 1000, 500)], [], 360, 100);
    expect(list.map((p) => p.id)).toEqual(["fun", "food", "rent"]);
    expect(list.map((p) => p.ring)).toEqual([0, 0, 1]);
    expect(list[2].size).toBe(26);
    expect(list[0].size).toBeLessThan(list[1].size);
  });
  it("shows eight at most and counts each day once", () => {
    const t = (localDate: string, reviewStatus = "approved") => ({ type: "expense", reviewStatus, categoryId: "c0", localDate });
    const list = planets(Array.from({ length: 10 }, (_, i) => row(`c${i}`, 100 - i)), [t("2026-12-01"), t("2026-12-01"), t("2026-12-02"), t("2026-12-03", "pending")], 360, 100);
    expect(list).toHaveLength(8);
    expect(list.find((p) => p.id === "c0")!.days).toBe(2);
  });
  it("draws the same sky every time, with one coloured star per transaction", () => {
    expect(skyStars(300, 200)).toEqual(skyStars(300, 200));
    expect(armStars(100, ["red", "blue"]).filter((s) => s.color)).toHaveLength(2);
  });
  it("turns a planet around the centre: near half at the bottom, far half at the top", () => {
    const p = { radius: 100, start: 0 };
    const near = planetSpot(p, 0.25, 0.5), far = planetSpot(p, 0.75, 0.5);
    expect(near.y).toBeCloseTo(50);
    expect(near.front).toBe(true);
    expect(far.y).toBeCloseTo(-50);
    expect(far.front).toBe(false);
    expect(planetSpot(p, 1, 0.5).x).toBeCloseTo(100);
  });
});
