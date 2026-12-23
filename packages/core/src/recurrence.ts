import { addMonthsClamped, isLocalDate, type LocalDate } from "./dates";

export type Frequency = "daily" | "weekly" | "monthly" | "yearly";
export interface RecurrenceRule {
  frequency: Frequency;
  anchorDate: LocalDate;
}

const p2 = (n: number) => String(n).padStart(2, "0");

function dayNumber(d: LocalDate): number {
  const [y, m, day] = d.split("-").map(Number) as [number, number, number];
  return Math.round(Date.UTC(y, m - 1, day) / 86_400_000);
}
function fromDayNumber(n: number): LocalDate {
  const t = new Date(n * 86_400_000);
  return `${String(t.getUTCFullYear()).padStart(4, "0")}-${p2(t.getUTCMonth() + 1)}-${p2(t.getUTCDate())}`;
}

/**
 * First occurrence of the rule strictly after `after`. Occurrences are always
 * derived from the anchor (never from the previous occurrence), so a monthly
 * rule anchored on the 31st returns to the 31st after a short month.
 */
export function nextOccurrence(rule: RecurrenceRule, after: LocalDate): LocalDate {
  const { frequency, anchorDate: anchor } = rule;
  if (!isLocalDate(anchor)) throw new RangeError(`Invalid LocalDate: ${anchor}`);
  if (!isLocalDate(after)) throw new RangeError(`Invalid LocalDate: ${after}`);
  if (after < anchor) return anchor;

  if (frequency === "monthly" || frequency === "yearly") {
    const months = frequency === "monthly" ? 1 : 12;
    const [ay, am] = anchor.split("-").map(Number) as [number, number];
    const [by, bm] = after.split("-").map(Number) as [number, number];
    let k = Math.max(1, Math.floor(((by - ay) * 12 + (bm - am)) / months));
    while (addMonthsClamped(anchor, k * months) <= after) k++;
    return addMonthsClamped(anchor, k * months);
  }
  const step = frequency === "daily" ? 1 : 7;
  const diff = dayNumber(after) - dayNumber(anchor);
  return fromDayNumber(dayNumber(anchor) + (Math.floor(diff / step) + 1) * step);
}
