import { parseAmount, type Minor } from "./money";

/** "spent 250 on zomato" to a draft expense; null when the text isn't that. Read on the device, never saved by itself. */
export function parseQuickAdd(text: string): { amount: Minor; title: string } | null {
  const m = /^(?:spent|spend|paid|pay|add)\s+(?:₹|rs\.?|inr)?\s*([\d,]+(?:\.\d{1,2})?)\s+(?:on|for|to|at)\s+(\S.*)$/i.exec(text.trim());
  const amount = m && parseAmount(m[1]);
  return m && amount ? { amount, title: (m[2][0].toUpperCase() + m[2].slice(1)).slice(0, 120) } : null;
}
