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
it("says when one is late, and doesn't when it can't know", () => {
  expect(billsAhead([cost("Rent", 100, { dueDay: 5 })], [], today)[0]).toMatchObject({ late: true, note: "Was due Sat 5 Dec" });
  expect(billsAhead([cost("Rent", 100, { dueDay: 5 }, null)], [], today)[0]).toMatchObject({ late: false, note: "Due 5 Jan 2027" });
});
it("a paid cost without a due day, a yearly one far off and a paused month leave nothing", () => {
  expect(billsAhead([cost("Gym", 100, {}, [{ localDate: "2026-12-02", amount: 100 }]), cost("Insurance", 100, { yearly: 1200, dueDay: 1, dueMonth: 6 })], [], today)).toEqual([]);
});
it("lists a repeat that pays a cost once, and leaves out what is over a month away", () => {
  const r = { id: "r", title: "rent", amount: 100, categoryId: null, frequency: "monthly" as const, nextDate: "2027-01-01" };
  expect(billsAhead([cost("Rent", 100, { dueDay: 1 }, [{ localDate: "2026-12-01", amount: 100 }])], [r, { ...r, id: "x", title: "Domain", nextDate: "2027-03-01" }], today).map((b) => b.key)).toEqual(["cost-0"]);
});
const every = (id: string, title: string, amount: number, categoryId: string | null, nextDate: string) => ({ id, title, amount, categoryId, frequency: "monthly" as const, nextDate });
const names = (bills: ReturnType<typeof billsAhead>) => bills.map((b) => [b.name, b.amount, b.due]);
it("a cost whose payments can't be told apart is listed for its next day, and its repeat once with it", () => {
  const gym = { ...cost("Gym", 150000, { dueDay: 5 }, null), categoryId: null };
  expect(names(billsAhead([gym], [every("g", "Gym", 150000, null, "2027-01-05")], today))).toEqual([["Gym", 150000, "2027-01-05"]]);
  expect(names(billsAhead([cost("Rent", 100, { dueDay: 1 }, null), cost("Society", 50, { dueDay: 1 }, null)], [], today))).toEqual([["Rent", 100, "2027-01-01"], ["Society", 50, "2027-01-01"]]);
});
it("a repeat with another name pays the cost of its category when the amount or the day agrees", () => {
  const net = { ...cost("Internet", 1000, { dueDay: 28 }), categoryId: "bills" };
  expect(names(billsAhead([net], [every("a", "ACT Fibernet", 1000, "bills", "2026-12-28"), every("b", "Airtel", 299, "bills", "2027-01-19")], today))).toEqual([["Internet", 1000, "2026-12-28"], ["Airtel", 299, "2027-01-19"]]);
});
it("shows the amount the repeat will add, not the one in the budget", () => {
  const rent = cost("Rent", 2200000, { dueDay: 1 }, [{ localDate: "2026-12-01", amount: 2200000 }]);
  expect(billsAhead([rent], [every("r", "Rent", 2400000, "rent", "2027-01-05")], today)).toMatchObject([{ name: "Rent", amount: 2400000, due: "2027-01-05", note: "5 Jan 2027 · added monthly" }]);
});
it("keeps a repeat whose cost has nothing to list", () => {
  expect(names(billsAhead([cost("Gym", 100, {}, [{ localDate: "2026-12-02", amount: 100 }])], [every("g", "Gym", 100, "gym", "2027-01-02")], today))).toEqual([["Gym", 100, "2027-01-02"]]);
});
