import { expect, it } from "vitest";
import { billsAhead } from "./bills";

const today = "2026-12-21";
const cost = (name: string, amount: number, over: object = {}, payments: { localDate: string; amount: number }[] | null = [], estimate = false) => ({ line: { name, amount, ...over }, estimate, categoryId: name.toLowerCase(), payments });

it("matches the design's December", () => {
  const bills = billsAhead([
    cost("Rent", 2200000, { dueDay: 1 }, [{ localDate: "2026-12-01", amount: 2200000 }]),
    cost("Electricity", 220000, {}, [{ localDate: "2026-12-10", amount: 144000 }], true),
    cost("Internet", 100000, { dueDay: 28 }, [], true),
  ], [{ id: "air", title: "Airtel recharge", amount: 29900, categoryId: "bills", frequency: "monthly", nextDate: "2027-01-19" }], today);
  expect(bills.map((b) => [b.name, b.amount, b.note])).toEqual([
    ["Internet", 100000, "Due Mon 28 Dec · estimate"],
    ["Electricity", 76000, "More expected this month"],
    ["Rent", 2200000, "Due 1 Jan 2027"],
    ["Airtel recharge", 29900, "19 Jan 2027 · added monthly"],
  ]);
});
it("says when one is late, and stays silent when it can't know", () => {
  expect(billsAhead([cost("Rent", 100, { dueDay: 5 })], [], today)[0]).toMatchObject({ late: true, note: "Was due Sat 5 Dec" });
  expect(billsAhead([cost("Rent", 100, { dueDay: 5 }, null)], [], today)).toEqual([]);
});
it("a paid cost without a due day, a yearly one far off and a paused month leave nothing", () => {
  expect(billsAhead([cost("Gym", 100, {}, [{ localDate: "2026-12-02", amount: 100 }]), cost("Insurance", 100, { yearly: 1200, dueDay: 1, dueMonth: 6 })], [], today)).toEqual([]);
});
it("lists a repeat that pays a cost once, and leaves out what is over a month away", () => {
  const r = { id: "r", title: "rent", amount: 100, categoryId: null, frequency: "monthly" as const, nextDate: "2027-01-01" };
  expect(billsAhead([cost("Rent", 100, { dueDay: 1 }, [{ localDate: "2026-12-01", amount: 100 }])], [r, { ...r, id: "x", title: "Domain", nextDate: "2027-03-01" }], today).map((b) => b.key)).toEqual(["cost-0"]);
});
