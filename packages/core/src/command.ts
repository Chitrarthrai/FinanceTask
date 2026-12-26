import { isLocalDate, type LocalDate } from "./dates";
import { addDays } from "./labels";
import { parseAmount, type Minor } from "./money";

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const DAY = /\s+(?:on\s+)?(?:(today|yesterday)|(\d{1,2})(?:st|nd|rd|th)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*)$/i;

/** A day at the end of the text. One still to come is last year's: money is spent before it is written down. */
function dayAtEnd(text: string, today: LocalDate): { rest: string; date: LocalDate } | null {
  const m = DAY.exec(text);
  if (!m) return null;
  const inYear = (y: number) => `${y}-${String(MONTHS.indexOf(m[3].toLowerCase()) + 1).padStart(2, "0")}-${m[2].padStart(2, "0")}`;
  const year = Number(today.slice(0, 4));
  const date = m[1] ? (m[1].toLowerCase() === "today" ? today : addDays(today, -1)) : inYear(year) <= today ? inYear(year) : inYear(year - 1);
  return isLocalDate(date) ? { rest: text.slice(0, m.index), date } : null;
}

/** "spent 250 on zomato yesterday" to a draft expense; null when the text isn't that. Read on the device, never saved by itself. */
export function parseQuickAdd(text: string, today?: LocalDate): { amount: Minor; title: string; date?: LocalDate } | null {
  const m = /^(?:spent|spend|paid|pay|add)\s+(?:₹|rs\.?|inr)?\s*([\d,]+(?:\.\d{1,2})?)\s+(?:on|for|to|at)\s+(\S.*)$/i.exec(text.trim());
  const amount = m && parseAmount(m[1]);
  if (!m || !amount) return null;
  const day = today ? dayAtEnd(m[2], today) : null, title = day?.rest ?? m[2];
  return { amount, title: (title[0].toUpperCase() + title.slice(1)).slice(0, 120), ...(day && { date: day.date }) };
}

/** Starts like an expense, but the amount or the name can't be read yet. */
export const almostQuickAdd = (text: string): boolean => /^(?:spent|spend|paid|pay)\s+(?:₹|rs\.?|inr)?\s*\d/i.test(text.trim()) && !parseQuickAdd(text);

/** "task: call the bank" or "add task call the bank" to a task's title. */
export const quickTask = (text: string): string | null => /^(?:(?:add|new)\s+)?task:?\s+(\S.*)$/i.exec(text.trim())?.[1] ?? null;
