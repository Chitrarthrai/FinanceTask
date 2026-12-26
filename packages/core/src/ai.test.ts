import { describe, expect, it } from "vitest";
import { aiFacts, effectOn, readyToSave, type Proposal } from "./ai";
import { budgetOn, type BudgetVersion } from "./index";

const zone = "Asia/Kolkata", now = new Date("2026-12-21T07:45:00Z"), today = "2026-12-21";
const categories = [{ id: "f", name: "Food", kind: "pocket", monthlyLimit: 600000 }, { id: "r", name: "Rent", kind: "fixed" }, { id: "s", name: "Salary", kind: "income" }];
const ready = (p: Partial<Proposal>) => readyToSave({ kind: "expense", title: "Zomato lunch", amount: "250", ...p } as Proposal, { today, timezone: zone, now, categories, past: [] });
const versions: BudgetVersion[] = [{ startsOn: "2000-01-01", alreadySpent: 0, settings: { monthlySalary: 3100000, fixed: [], variable: [], savings: { mode: "percent", value: 0 }, emergencyFund: 0 } }];
const b = { ...budgetOn(versions, [], today), today, timezone: zone, currency: "INR" as const, settings: { emergencyFund: 0 } };

describe("readyToSave", () => {
  it("fills an expense for today, and never in the future", () => {
    expect(ready({ category: "food" })).toMatchObject({ date: today, category: { id: "f" }, input: { amount: 25000, categoryId: "f", occurredAt: "2026-12-21T07:45:00.000Z" } });
    expect(ready({ date: "2027-01-05" })).toMatchObject({ date: today });
    expect(ready({ time: "23:00" })).toMatchObject({ input: { occurredAt: now.toISOString() } });
    expect(ready({ date: "2026-12-19", time: "20:00" })).toMatchObject({ date: "2026-12-19", input: { occurredAt: "2026-12-19T14:30:00.000Z" } });
  });
  it("only takes a category of the right type, and guesses when none is named", () => {
    expect(ready({ category: "Salary" })).toMatchObject({ category: { id: "f" } });
    expect(ready({ kind: "income", title: "Freelance", category: "Food" })).toMatchObject({ input: { type: "income", categoryId: null } });
  });
  it("refuses an amount it can't read", () => { expect(ready({ amount: "lots" })).toBeNull(); expect(ready({ amount: undefined })).toBeNull(); });
  it("makes a task, with a reminder only when it has a date", () => {
    expect(ready({ kind: "task", title: "Pay rent", date: "2027-01-01", time: "09:00" })).toMatchObject({ kind: "task", input: { dueAt: "2027-01-01T03:30:00.000Z", remindMinutesBefore: 0 } });
    expect(ready({ kind: "task", title: "Call" })).toMatchObject({ date: null, input: { dueAt: null, remindMinutesBefore: null } });
  });
});
describe("effectOn", () => {
  it("says what today becomes, only when it changes", () => {
    expect(effectOn(ready({})!, b)).toMatch(/^Today's left goes from ₹\S+ to ₹\S+\.$/);
    expect(effectOn(ready({ amount: "99999" })!, b)).toMatch(/ over\.$/);
    expect(effectOn(ready({ category: "Rent" })!, b)).toBeNull();
    expect(effectOn(ready({ date: "2026-12-20" })!, b)).toBeNull();
  });
});
describe("aiFacts", () => {
  const entry = (i: number, over = {}) => ({ title: `Shop ${i}`, type: "expense" as const, amount: 10000, categoryId: "f", localDate: today, reviewStatus: "approved", ...over });
  it("adds up by category and leaves out what isn't approved", () => {
    const text = aiFacts(b, categories, [entry(1), entry(2), entry(3, { reviewStatus: "pending" }), entry(4, { categoryId: null })], [{ title: "Rent", dueAt: null, status: "todo" }, { title: "Old", dueAt: null, status: "done" }]);
    expect(text).toContain("- Food: ₹200.00 (₹6,000.00)");
    expect(text).toContain("- without a category: ₹100.00");
    expect(text).not.toContain("Shop 3");
    expect(text).toContain("Open tasks: 1");
  });
  it("stays under what the server takes", () => {
    const long = "x".repeat(200);
    expect(aiFacts(b, Array.from({ length: 200 }, (_, i) => ({ id: `${i}`, name: long, kind: "pocket" })), Array.from({ length: 900 }, (_, i) => entry(i, { title: long })), []).length).toBeLessThan(8000);
  });
});
