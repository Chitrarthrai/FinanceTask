import { describe, it, expect } from "vitest";
import { toMinor, fromMinor, formatMoney } from "./money";

describe("money", () => {
  it("toMinor rounds half away from zero to 2dp", () => {
    expect(toMinor("836.364")).toBe(83636);
    expect(toMinor(0.005)).toBe(1);
    expect(toMinor("1.005")).toBe(101);
    expect(toMinor("-1.005")).toBe(-101);
    expect(toMinor(-0.005)).toBe(-1);
    expect(toMinor(85000)).toBe(8500000);
    expect(toMinor("0.1")).toBe(10);
  });
  it("toMinor throws RangeError on invalid input", () => {
    expect(() => toMinor("abc")).toThrow(RangeError);
    expect(() => toMinor(NaN)).toThrow(RangeError);
    expect(() => toMinor(Infinity)).toThrow(RangeError);
    expect(() => toMinor("")).toThrow(RangeError);
  });
  it("fromMinor", () => {
    expect(fromMinor(83636)).toBe(836.36);
    expect(fromMinor(-5)).toBe(-0.05);
  });
  it("formatMoney", () => {
    expect(formatMoney(83636, "INR")).toBe("₹836.36");
    expect(formatMoney(8500000, "INR")).toBe("₹85,000.00");
    expect(formatMoney(-83636, "INR")).toMatch(/^-₹836\.36$/);
  });
});
