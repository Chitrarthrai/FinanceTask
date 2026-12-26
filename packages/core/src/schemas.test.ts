import { describe, expect, it } from "vitest";
import {
  BudgetSettingsInputSchema,
  CategoryInputSchema,
  LocalDateSchema,
  TaskInputSchema,
  TransactionInputSchema,
  type BudgetSettings,
  type BudgetSettingsInput,
} from "./index";

type Equal<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
const typesMatch: Equal<BudgetSettingsInput, BudgetSettings> = true;

const uuid = "123e4567-e89b-12d3-a456-426614174000";
const tx = {
  type: "expense",
  amount: 25000,
  title: "  Lunch  ",
  categoryId: uuid,
  occurredAt: "2026-12-21T07:30:00.000Z",
};
const task = {
  title: "Pay rent",
  status: "todo",
  priority: "high",
  dueAt: "2026-12-25T10:00:00.000Z",
  remindMinutesBefore: 60,
  repeat: "monthly",
  categoryId: null,
  tags: ["home"],
};
const budget = {
  monthlySalary: 5000000,
  fixed: [{ name: "Rent", amount: 1500000 }],
  variable: [{ name: "Food", amount: 800000 }],
  savings: { mode: "percent", value: 20 },
  emergencyFund: 1000000,
};

describe("TransactionInputSchema", () => {
  it("accepts valid input and trims title", () => {
    const r = TransactionInputSchema.safeParse(tx);
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.title).toBe("Lunch");
  });
  it.each([-500, 0, 1.5])("rejects amount %s", (amount) => {
    expect(TransactionInputSchema.safeParse({ ...tx, amount }).success).toBe(false);
  });
  it("rejects empty/overlong title, bad uuid, bad datetime", () => {
    expect(TransactionInputSchema.safeParse({ ...tx, title: "   " }).success).toBe(false);
    expect(TransactionInputSchema.safeParse({ ...tx, title: "x".repeat(121) }).success).toBe(false);
    expect(TransactionInputSchema.safeParse({ ...tx, categoryId: "nope" }).success).toBe(false);
    expect(TransactionInputSchema.safeParse({ ...tx, occurredAt: "2026-12-21" }).success).toBe(false);
  });
  it("allows null category and limits optional fields", () => {
    expect(TransactionInputSchema.safeParse({ ...tx, categoryId: null }).success).toBe(true);
    expect(TransactionInputSchema.safeParse({ ...tx, paymentMethod: "x".repeat(41) }).success).toBe(false);
    expect(TransactionInputSchema.safeParse({ ...tx, notes: "x".repeat(501) }).success).toBe(false);
  });
});

describe("TaskInputSchema", () => {
  it("accepts valid task", () => {
    expect(TaskInputSchema.safeParse(task).success).toBe(true);
  });
  it("requires notDoneReason when not_done, at that path", () => {
    const r = TaskInputSchema.safeParse({ ...task, status: "not_done" });
    expect(r.success).toBe(false);
    if (!r.success) expect(r.error.issues.some((i) => i.path.join(".") === "notDoneReason")).toBe(true);
    expect(TaskInputSchema.safeParse({ ...task, status: "not_done", notDoneReason: "sick" }).success).toBe(true);
  });
  it("remindMinutesBefore requires dueAt", () => {
    const r = TaskInputSchema.safeParse({ ...task, dueAt: null });
    expect(r.success).toBe(false);
    if (!r.success) expect(r.error.issues[0]?.path).toEqual(["remindMinutesBefore"]);
    expect(TaskInputSchema.safeParse({ ...task, dueAt: null, remindMinutesBefore: null, repeat: "none" }).success).toBe(true);
    expect(TaskInputSchema.safeParse({ ...task, dueAt: null, remindMinutesBefore: null, repeat: "weekly" }).success).toBe(false); // the database refuses it too
  });
  it("restricts remind values and tag count", () => {
    expect(TaskInputSchema.safeParse({ ...task, remindMinutesBefore: 5 }).success).toBe(false);
    expect(TaskInputSchema.safeParse({ ...task, tags: Array(11).fill("a") }).success).toBe(false);
  });
});

describe("BudgetSettingsInputSchema", () => {
  it("type matches BudgetSettings", () => {
    expect(typesMatch).toBe(true);
  });
  it("accepts valid settings, both savings modes", () => {
    expect(BudgetSettingsInputSchema.safeParse(budget).success).toBe(true);
    expect(
      BudgetSettingsInputSchema.safeParse({ ...budget, savings: { mode: "amount", value: 0 } }).success,
    ).toBe(true);
  });
  it.each([-1, 100.01, Infinity, -Infinity, NaN])("rejects percent %s", (value) => {
    expect(BudgetSettingsInputSchema.safeParse({ ...budget, savings: { mode: "percent", value } }).success).toBe(false);
  });
  it("accepts percent bounds 0 and 100", () => {
    for (const value of [0, 100])
      expect(BudgetSettingsInputSchema.safeParse({ ...budget, savings: { mode: "percent", value } }).success).toBe(true);
  });
  it("rejects negative or fractional amounts", () => {
    expect(BudgetSettingsInputSchema.safeParse({ ...budget, savings: { mode: "amount", value: -1 } }).success).toBe(false);
    expect(BudgetSettingsInputSchema.safeParse({ ...budget, monthlySalary: -1 }).success).toBe(false);
    expect(BudgetSettingsInputSchema.safeParse({ ...budget, emergencyFund: 1.5 }).success).toBe(false);
    expect(BudgetSettingsInputSchema.safeParse({ ...budget, fixed: [{ name: "Rent", amount: -5 }] }).success).toBe(false);
    expect(BudgetSettingsInputSchema.safeParse({ ...budget, variable: [{ name: "Food", amount: 0.5 }] }).success).toBe(false);
  });
});

describe("CategoryInputSchema", () => {
  const cat = { name: "Food", kind: "variable", color: "#A1b2C3", monthlyLimit: null };
  it("accepts valid category", () => {
    expect(CategoryInputSchema.safeParse(cat).success).toBe(true);
    expect(CategoryInputSchema.safeParse({ ...cat, monthlyLimit: 100000, icon: "pizza" }).success).toBe(true);
  });
  it("rejects bad color, name, kind, limit", () => {
    expect(CategoryInputSchema.safeParse({ ...cat, color: "red" }).success).toBe(false);
    expect(CategoryInputSchema.safeParse({ ...cat, color: "#12345" }).success).toBe(false);
    expect(CategoryInputSchema.safeParse({ ...cat, name: "" }).success).toBe(false);
    expect(CategoryInputSchema.safeParse({ ...cat, name: "x".repeat(41) }).success).toBe(false);
    expect(CategoryInputSchema.safeParse({ ...cat, kind: "other" }).success).toBe(false);
    expect(CategoryInputSchema.safeParse({ ...cat, monthlyLimit: 1.5 }).success).toBe(false);
  });
  it("rejects negative monthlyLimit, accepts 0 and null", () => {
    expect(CategoryInputSchema.safeParse({ ...cat, monthlyLimit: -1 }).success).toBe(false);
    expect(CategoryInputSchema.safeParse({ ...cat, monthlyLimit: 0 }).success).toBe(true);
    expect(CategoryInputSchema.safeParse({ ...cat, monthlyLimit: null }).success).toBe(true);
  });
});

describe("LocalDateSchema", () => {
  it("reuses core calendar validation", () => {
    expect(LocalDateSchema.safeParse("2026-02-28").success).toBe(true);
    expect(LocalDateSchema.safeParse("2026-02-30").success).toBe(false);
    expect(LocalDateSchema.safeParse("2026-2-3").success).toBe(false);
  });
});
