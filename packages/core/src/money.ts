/** Integer minor units (paise for INR). */
export type Minor = number;
export type CurrencyCode = "INR" | "USD" | "EUR" | "GBP" | "JPY" | "AUD";

const DECIMAL = /^([+-]?)(\d*)(?:\.(\d*))?$/;

/**
 * Converts a major-unit amount to minor units, rounding half away from zero
 * to 2 decimal places. Works on the decimal string so 1.005 -> 101.
 */
export function toMinor(major: number | string): Minor {
  let s: string;
  if (typeof major === "number") {
    if (!Number.isFinite(major)) throw new RangeError(`Invalid amount: ${major}`);
    s = /e/i.test(String(major)) ? major.toFixed(20) : String(major);
  } else {
    s = major.trim();
  }
  const m = DECIMAL.exec(s);
  if (!m || (m[2] === "" && (m[3] ?? "") === "")) {
    throw new RangeError(`Invalid amount: ${String(major)}`);
  }
  const sign = m[1] === "-" ? -1 : 1;
  const intPart = m[2] === "" ? "0" : m[2]!;
  const frac = (m[3] ?? "").padEnd(3, "0");
  let minor = Number(intPart) * 100 + Number(frac.slice(0, 2));
  if (Number(frac[2]) >= 5) minor += 1;
  if (!Number.isSafeInteger(minor)) throw new RangeError(`Amount out of range: ${String(major)}`);
  return minor === 0 ? 0 : sign * minor;
}

export function fromMinor(m: Minor): number {
  return m / 100;
}

export function formatMoney(m: Minor, currency: CurrencyCode, locale = "en-IN"): string {
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(fromMinor(m)).replace("-", "−");
}

/** Like formatMoney but without a trailing `.00`, for supporting text. */
export function formatMoneyShort(m: Minor, currency: CurrencyCode, locale = "en-IN"): string {
  return formatMoney(m, currency, locale).replace(/\.00(?=\D*$)/, "");
}

/** An amount as typed ("1,250.50") to minor units; null unless it is positive with at most 2 decimals. */
export function parseAmount(text: string): Minor | null {
  const typed = text.replace(/\s/g, "").replace(/^(rs\.?|inr|[₹$€£¥])/i, "");
  // Commas only where a grouped number has them (1,00,000 or 100,000): "1,50" is more likely a typo than 150.
  if (typed.includes(",") && !/^\d{1,3}(,\d{2,3})*,\d{3}(\.\d*)?$/.test(typed)) return null;
  const plain = typed.replace(/,/g, "");
  if (!/^(\d{1,10}(\.\d{0,2})?|\.\d{1,2})$/.test(plain)) return null;
  const minor = toMinor(plain);
  return minor > 0 ? minor : null;
}

/** Why `parseAmount` refused a text. */
export const amountAdvice = (text: string): string =>
  /^\d{11}/.test(text.replace(/[,\s]/g, "")) ? "That amount is too large."
  : text.includes(",") && parseAmount(text.replace(/,/g, "")) !== null ? "Check the comma: write 1,500 or 1.50."
  : "Enter an amount above 0, with up to 2 decimals.";

export const signedMoney = (t: { type: "expense" | "income"; amount: Minor }, currency: CurrencyCode): string =>
  `${t.type === "income" ? "+" : "−"}${formatMoney(t.amount, currency)}`;
