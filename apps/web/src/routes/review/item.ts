import type { Payee, Transaction, Waiting } from "@financetask/api";
import { fromMinor, isUpiId, methodIn, parseBankSms, tidyMerchant, toLocalDate, toLocalTime, type LocalDate } from "@financetask/core";
import type { Fields } from "../../ui/entry";

/** Something to decide on: a row that waits on the server, or a message pasted here. */
export interface Item {
  id: string;
  waiting: Waiting | null;
  text: string | null;
  start: Fields;
  /** The UPI ID it was paid to, when the message has one. */
  upiId: string | null;
  missing: { amount: boolean; title: boolean; date: boolean };
}

export function fromMessage(id: string, text: string, now: Date, timeZone: string, payees: Payee[], past: Transaction[]): Item {
  const today = toLocalDate(now, timeZone);
  const p = parseBankSms(text, today);
  const upiId = p?.merchant && isUpiId(p.merchant) ? p.merchant.toLowerCase() : null;
  const known = payees.find((x) => x.upiId === upiId);
  // A date still to come is one the message didn't mean as the day it was paid.
  const date: LocalDate = p?.occurredOn && p.occurredOn <= today ? p.occurredOn : today;
  return {
    id, waiting: null, text, upiId,
    start: {
      type: p?.type ?? "expense", amount: p ? fromMinor(p.amount).toFixed(2) : "",
      title: known?.name ?? (p?.merchant && !upiId ? tidyMerchant(p.merchant, past.map((t) => t.title)) : ""),
      categoryId: known?.categoryId ?? null, date, time: date === today ? toLocalTime(now, timeZone) : "12:00", method: methodIn(text) ?? "", notes: "",
    },
    missing: { amount: !p, title: !p?.merchant, date: !p?.occurredOn || p.occurredOn > today },
  };
}

export function fromWaiting(w: Waiting, timeZone: string): Item {
  const at = new Date(w.occurredAt);
  const merchant = w.rawText ? parseBankSms(w.rawText)?.merchant : null;
  return {
    id: w.id, waiting: w, text: w.rawText, upiId: merchant && isUpiId(merchant) ? merchant.toLowerCase() : null,
    start: { type: w.type, amount: fromMinor(w.amount).toFixed(2), title: isUpiId(w.title) ? "" : w.title, categoryId: w.categoryId, date: toLocalDate(at, timeZone), time: toLocalTime(at, timeZone), method: w.paymentMethod ?? "", notes: w.notes ?? "" },
    missing: { amount: false, title: false, date: false },
  };
}
