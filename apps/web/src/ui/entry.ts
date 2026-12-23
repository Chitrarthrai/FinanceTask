import type { Category, Transaction } from "@financetask/api";
import { fromLocalDateTime, parseAmount, shortDate, toLocalDate, toLocalTime, type LocalDate, type TransactionInput } from "@financetask/core";

export interface Draft { amount: number; title: string }
export type EntryType = Transaction["type"];

export const forType = (categories: Category[], type: EntryType) => categories.filter((c) => (c.kind === "income") === (type === "income"));
export const symbolOf = (currency: string) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency }).formatToParts(0).find((p) => p.type === "currency")?.value ?? currency;
export const ordinal = (date: LocalDate) => {
  const n = Number(date.slice(8));
  const end = n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th";
  return `${n}${end}`;
};
export const dayName = (date: LocalDate, today: LocalDate) => (date === today ? "Today" : shortDate(date));

export interface Fields { type: EntryType; amount: string; title: string; categoryId: string | null; date: LocalDate; time: string; method: string; notes: string }

/** What is wrong with the form, or the input to save. `original` keeps an untouched date and time to the second. */
export function toInput(f: Fields, today: LocalDate, timeZone: string, original?: Transaction): { input: TransactionInput } | { amount?: string; title?: string; date?: string } {
  const amount = parseAmount(f.amount);
  const at = original && new Date(original.occurredAt);
  const untouched = at && f.date === toLocalDate(at, timeZone) && f.time === toLocalTime(at, timeZone);
  const wrong = {
    amount: amount !== null ? undefined : /^\d{11}/.test(f.amount.replace(/[,\s]/g, "")) ? "That amount is too large. Nothing was saved."
      : f.amount.includes(",") && parseAmount(f.amount.replace(/,/g, "")) !== null ? "Check the comma: write 1,500 or 1.50. Nothing was saved." : "Enter an amount above 0, with up to 2 decimals. Nothing was saved.",
    title: f.title.trim() ? undefined : "Say what it was",
    date: !untouched && f.date > today ? "Pick today or an earlier day" : undefined,
  };
  if (amount === null || wrong.title || wrong.date) return wrong;
  return {
    input: {
      type: f.type, amount, title: f.title, categoryId: f.categoryId,
      occurredAt: untouched ? at.toISOString() : fromLocalDateTime(f.date, f.time, timeZone),
      paymentMethod: f.method || undefined, notes: f.notes.trim() || undefined,
    },
  };
}
