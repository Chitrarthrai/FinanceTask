import { describe, expect, it } from "vitest";
import { guessCategory } from "./guess";

const cats = [
  { id: "f", name: "Food", kind: "pocket" }, { id: "t", name: "Transport", kind: "pocket" }, { id: "e", name: "Entertainment", kind: "pocket" },
  { id: "u", name: "Utilities", kind: "variable" }, { id: "s", name: "Salary", kind: "income" }, { id: "b", name: "Beans", kind: "pocket" },
];
const past = [
  { title: "Third Wave coffee", type: "expense" as const, categoryId: "b" },
  { title: "Zomato", type: "expense" as const, categoryId: null },
  { title: "Gone cafe", type: "expense" as const, categoryId: "deleted" },
];
const guess = (title: string, type: "expense" | "income" = "expense") => guessCategory(title, type, past, cats);

describe("guessCategory", () => {
  it("follows what the user did before, whatever the word usually means", () => {
    expect(guess("third wave COFFEE")).toBe("b");
    expect(guess("Coffee with Riya")).toBe("b");
  });
  it("falls back to common words, matched to the user's own categories", () => {
    expect(guess("Zomato")).toBe("f");
    expect(guess("Uber to office")).toBe("t");
    expect(guess("PVR movie")).toBe("e");
    expect(guess("Airtel recharge")).toBe("u");
    expect(guess("Acme payroll", "income")).toBe("s");
  });
  it("guesses nothing rather than something silly", () => {
    expect(guess("")).toBeNull();
    expect(guess("Riya")).toBeNull();
    expect(guessCategory("Gift with card", "expense", [{ title: "Lunch with Riya", type: "expense", categoryId: "f" }], cats)).toBeNull();
    expect(guess("Autograph")).toBeNull(); // not an auto ride
    expect(guess("Gone cafe")).toBe("f"); // its old category was deleted
    expect(guess("Zomato refund", "income")).toBeNull();
  });
});
it("doesn't take a category from where a cash machine stands", () => expect(guessCategory("ATM SBI Koramangala", "expense", [{ title: "Auto to Koramangala", type: "expense", categoryId: "t" }], [{ id: "t", name: "Transport", kind: "pocket" }])).toBeNull());
