import type { Category, Transaction } from "@financetask/api";
import { formatMoney, type CurrencyCode } from "@financetask/core";
import { categoryColor, clock } from "../lib/format";

const SOURCE = { manual: null, recurring: "Repeats", ai: "AI", shared_sms: "SMS" } as const;

export const signed = (t: Pick<Transaction, "type" | "amount">, currency: CurrencyCode) =>
  `${t.type === "income" ? "+" : "−"}${formatMoney(t.amount, currency)}`;

export function TransactionRow({ t, category, currency, timeZone, when, onOpen }: {
  t: Transaction;
  category?: Category;
  currency: CurrencyCode;
  timeZone: string;
  when?: string;
  onOpen?: () => void;
}) {
  const saving = t.id.startsWith("temp-");
  const meta = [category?.name ?? "No category", t.paymentMethod, when ?? clock(t.occurredAt, timeZone)].filter(Boolean).join(" · ");
  const body = (
    <>
      <span className="bead size-8" style={{ "--c": categoryColor(category?.color ?? null) } as React.CSSProperties} aria-hidden="true" />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-small font-medium">{t.title}</span>
        <span className="flex items-center gap-2 text-caption text-muted">
          <span className="truncate">{meta}</span>
          {SOURCE[t.source] && <span className="tag">{SOURCE[t.source]}</span>}
          {t.reviewStatus === "pending" && <span className="tag" style={{ "--tone": "var(--color-warning)" } as React.CSSProperties}>To review</span>}
          {saving && <span className="tag">Saving…</span>}
        </span>
      </span>
      <span className={`num amt whitespace-nowrap font-semibold ${t.type === "income" ? "text-success" : ""}`}>{signed(t, currency)}</span>
    </>
  );
  const row = "flex min-h-[56px] w-full items-center gap-3 border-t border-border py-1.5 text-left";
  return onOpen && !saving ? (
    <button type="button" className={`${row} cursor-pointer`} onClick={onOpen}>{body}</button>
  ) : (
    <div className={row}>{body}</div>
  );
}
