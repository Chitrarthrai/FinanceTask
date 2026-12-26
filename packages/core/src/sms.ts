import { isLocalDate, type LocalDate } from "./dates";
import { toMinor, type Minor } from "./money";

export interface ParsedSms {
  type: "expense" | "income";
  amount: Minor;
  merchant: string | null;
  occurredOn: LocalDate | null;
  confidence: "high" | "low";
}

const EXPENSE_VERBS = /(?<![a-z])(debited|spent|sent|paid|withdrawn)(?![a-z])/gi;
const INCOME_VERBS = /(?<![a-z])(credited|received|refund)(?![a-z])/gi;

const NEVER_PARSE =
  /\botp\b|one[- ]time password|(?:do not|don't|never) share|\bpromo(?:tion)?\b|\bcashback offer\b|\boffer\b|\bapply now\b|\bcongratulations\b|\bwill be (?:credited|debited|deducted|charged)\b|\bto be (?:credited|debited|deducted|charged)\b|\bis scheduled\b|\bscheduled (?:for|on)\b|\bdue for debit\b/i;
/** Automatic payments are announced before they happen: only one that says it was debited counts. */
const AUTOMATIC = /\bauto[- ]?(?:debit|pay)\b|\bmandate\b/i;
const HAPPENED = /(?:rs\.?|inr|₹)\s*\d[\d,.]*\s+(?:(?:has been|was|is)\s+)?(?:successfully\s+)?debited\b|\bdebited\s+(?:by|with|for)\s+(?:rs|inr|₹|\d)/i;
const DUE_REMINDER = /\b(?:is|are|was) due\b|\bdue (?:date|on|by)\b|\bamount due\b|\boverdue\b/i;

const AMOUNT = /(?<![a-z])(?:rs\.?|inr|₹)\s*(\d[\d,]*(?:\.\d+)?)/gi;
/** SBI writes "debited by 85.0". */
const BARE_AMOUNT = /\b(?:debited|credited)\s+(?:by|with|for)\s+(\d[\d,]*(?:\.\d+)?)(?![\d/-])/i;
const BALANCE_BEFORE = /\b(?:bal(?:ance)?|avl|avail(?:able)?)\b[\s:.-]*(?:(?:is|of)\b[\s:.-]*)?$/i;

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};
const MONTH_NAMES =
  "jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?";
const DATE_NUMERIC = /(?<![\d.])(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})(?![\d])/g;
const DATE_ISO = /(?<!\d)(\d{4})-(\d{2})-(\d{2})(?!\d)/g;
const DATE_NAMED = new RegExp(
  `(?<![\\d.])(\\d{1,2})[-/ ]?(${MONTH_NAMES})[-/ ,]*(\\d{4}|\\d{2})(?![\\d])`,
  "gi",
);

function firstIndex(text: string, re: RegExp): number {
  re.lastIndex = 0;
  const m = re.exec(text);
  return m ? m.index : -1;
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function buildDate(d: number, m: number, yRaw: string): LocalDate | null {
  const y = yRaw.length === 2 ? 2000 + Number(yRaw) : Number(yRaw);
  const s = `${String(y).padStart(4, "0")}-${pad2(m)}-${pad2(d)}`;
  return isLocalDate(s) ? s : null;
}

const DATE_NO_YEAR = new RegExp(`\\bon\\s+(\\d{1,2})[-/ ]?(${MONTH_NAMES})\\b`, "i");
/** "on 03-Dec": the last such day, since a payment isn't in the future. */
function dateWithoutYear(text: string, today: LocalDate): LocalDate | null {
  const m = DATE_NO_YEAR.exec(text);
  if (!m) return null;
  const month = MONTHS[m[2]!.slice(0, 3).toLowerCase()]!, year = Number(today.slice(0, 4));
  const at = buildDate(Number(m[1]), month, String(year));
  return at && at > today ? buildDate(Number(m[1]), month, String(year - 1)) : at;
}

function parseDate(text: string, today?: LocalDate): LocalDate | null {
  const hits: { index: number; date: LocalDate | null }[] = [];
  for (const m of text.matchAll(DATE_NUMERIC)) {
    hits.push({ index: m.index ?? 0, date: buildDate(Number(m[1]), Number(m[2]), m[3]!) });
  }
  for (const m of text.matchAll(DATE_ISO)) hits.push({ index: m.index ?? 0, date: buildDate(Number(m[3]), Number(m[2]), m[1]!) });
  for (const m of text.matchAll(DATE_NAMED)) {
    const month = MONTHS[m[2]!.slice(0, 3).toLowerCase()]!;
    hits.push({ index: m.index ?? 0, date: buildDate(Number(m[1]), month, m[3]!) });
  }
  hits.sort((a, b) => a.index - b.index);
  // First date in the message; an impossible one yields null, never a guess.
  return hits.length > 0 ? hits[0]!.date : today ? dateWithoutYear(text, today) : null;
}

function findAmount(text: string): Minor | null {
  for (const m of text.matchAll(AMOUNT)) {
    const before = text.slice(Math.max(0, (m.index ?? 0) - 24), m.index ?? 0);
    if (BALANCE_BEFORE.test(before)) continue;
    try {
      const v = toMinor(m[1]!.replace(/,/g, ""));
      return v > 0 ? v : null;
    } catch {
      return null;
    }
  }
  const bare = BARE_AMOUNT.exec(text);
  return bare ? toMinor(bare[1]!.replace(/,/g, "")) || null : null;
}

const STOP = "(?=\\s+(?:on|vpa|via|ref|refno|upi|avl|avail|available|bal|balance|txn|using|dated|info|credited)\\b|\\s+from\\s+(?:your\\s+)?(?:a/c|acct?|account|card)\\b|\\s*\\(|[.,;](?:\\s|$)|$)";
/** The same for a pattern that tells capitals apart: "On", "ON" and "on" all end a name. */
const STOP_CASED = STOP.replace(/\b(?:on|vpa|via|ref|refno|upi|avl|avail|available|bal|balance|txn|using|dated|info)\b/g, (w) => `${w}|${w[0]!.toUpperCase()}${w.slice(1)}|${w.toUpperCase()}`);
const NAME = "([^\\s;,][^;,]*?)";
const BAD_MERCHANT =
  /^(?:a\/c|acct|account|your|xx|x{2,}|\*|no\b|the\b|block\b|call\b|sms\b|you\b|me\b|us\b|bank\b)/i;
const BOILERPLATE = /\b(?:not you|if not done by you|if this (?:was )?not|call\b|sms block|to block|dial\b|report\b)/i;
const TIME_OR_NUMBER = /^[\d\s:.,/-]+(?:am|pm)?$/i;

function cleanMerchant(raw: string): string | null {
  const s = raw.replace(/\s+/g, " ").replace(/^vpa\s+/i, "").replace(/[\s.,;:]+$/, "").trim();
  if (!s || s.length > 60 || BAD_MERCHANT.test(s) || /^[\d\s*xX-]+$/.test(s) || TIME_OR_NUMBER.test(s)) return null;
  return s;
}

function findMerchant(fullText: string, type: "expense" | "income"): string | null {
  const cut = fullText.search(BOILERPLATE);
  const text = cut >= 0 ? fullText.slice(0, cut) : fullText;
  const patterns: RegExp[] =
    type === "expense"
      ? [
          new RegExp(`\\bcredited to\\s+${NAME}${STOP}`, "gi"),
          new RegExp(`;\\s*([^;,]+?)\\s+credited\\b`, "gi"),
          /\bUPI\/P2[MA]\/\d+\/([^\n/]+)/gi,
          new RegExp(`\\bat\\s+${NAME}${STOP}`, "gi"),
          new RegExp(`\\b(?:[Tt]o|towards)\\s+(?:VPA\\s+)?(\\S+@\\S+?|[A-Z][^;,]*?)${STOP_CASED}`, "g"),
          // "spent using a card on 21-Dec-26 on AMAZON PAY IN"
          /\bspent\b.*?\bon\s+(?!\d)([A-Z][^;,.]*?)(?=\.|$)/g,
        ]
      : [new RegExp(`\\b(?:from|by)\\s+${NAME}${STOP}`, "gi")];
  for (const re of patterns) {
    for (const m of text.matchAll(re)) {
      const merchant = cleanMerchant(m[1]!);
      if (merchant) return merchant;
    }
  }
  return null;
}

/**
 * Parses an Indian bank/UPI transaction SMS. Returns null for anything that is
 * not clearly a debit or credit (OTPs, offers, balance alerts, due reminders).
 * Never guesses: a missing merchant or date lowers confidence. With `today`, a
 * date that has no year is read as the last such day.
 */
export function parseBankSms(text: string, today?: LocalDate): ParsedSms | null {
  const t = text.trim();
  if (!t || NEVER_PARSE.test(t) || DUE_REMINDER.test(t) || (AUTOMATIC.test(t) && !HAPPENED.test(t))) return null;

  const expenseAt = firstIndex(t, EXPENSE_VERBS);
  const incomeAt = firstIndex(t, INCOME_VERBS);
  if (expenseAt < 0 && incomeAt < 0) return null;
  // The earliest verb decides, so a later "credited to <merchant>" can't flip a debit.
  const type: "expense" | "income" =
    incomeAt < 0 || (expenseAt >= 0 && expenseAt < incomeAt) ? "expense" : "income";

  const amount = findAmount(t);
  if (amount === null) return null;

  const merchant = findMerchant(t, type);
  const occurredOn = parseDate(t, today);
  return {
    type,
    amount,
    merchant,
    occurredOn,
    confidence: merchant && occurredOn ? "high" : "low",
  };
}

export const isUpiId = (name: string) => /^[a-z0-9._-]+@[a-z0-9.-]+$/i.test(name.trim());

/** Banks write names in capitals. A name used before keeps its spelling. */
export function tidyMerchant(name: string, known: string[] = []): string {
  const same = known.find((k) => k.trim().toLowerCase() === name.trim().toLowerCase());
  if (same) return same;
  return name === name.toUpperCase() && !isUpiId(name) ? name.toLowerCase().replace(/(^|[\s&/-])\p{L}/gu, (c) => c.toUpperCase()) : name;
}

/** How it was paid, when the message says so. */
export const methodIn = (text: string): "upi" | "card" | "cash" | "bank_transfer" | null =>
  /\b(?:upi|vpa)\b|\S@[a-z]/i.test(text) ? "upi" : /\bcard\b/i.test(text) ? "card" : /\batm\b|\bwithdrawn\b/i.test(text) ? "cash" : /\b(?:neft|imps|rtgs|a\/c|acct?|account)\b/i.test(text) ? "bank_transfer" : null;
