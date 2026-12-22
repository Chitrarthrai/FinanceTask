/** Stored values; free text from older rows is allowed too. */
export const PAYMENT_METHODS = ["upi", "cash", "card", "bank_transfer"] as const;

const LABELS: Record<string, string> = { upi: "UPI", cash: "Cash", card: "Card", bank_transfer: "Bank transfer" };

export const paymentLabel = (method: string | null): string | null =>
  method === null ? null : (LABELS[method.toLowerCase()] ?? method);
