import type { Category, Transaction } from "@financetask/api";
import { clock, paymentLabel, signedMoney, type CurrencyCode } from "@financetask/core";
import { categoryColor } from "../lib/format";
import { Icon } from "./Icon";

const Tag = ({ icon, tone, children }: { icon?: Parameters<typeof Icon>[0]["name"]; tone: string; children: string }) => (
  <span className="tag h-6 flex-none gap-1" style={{ "--tone": tone } as React.CSSProperties}>{icon && <Icon name={icon} size={12} />}{children}</span>
);

export function TransactionRow({ t, category, currency, timeZone, when, repeats, flag, selected, fresh, onOpen }: {
  t: Transaction;
  category?: Category;
  currency: CurrencyCode;
  timeZone: string;
  when?: string;
  /** How often it repeats, for example "Monthly". */
  repeats?: string;
  flag?: "draft" | "repeat-off";
  selected?: boolean;
  /** Just added: it pops in. */
  fresh?: boolean;
  onOpen?: () => void;
}) {
  const saving = t.id.startsWith("temp-");
  const bill = t.type === "expense" && (category?.kind === "fixed" || category?.kind === "variable");
  // A category that didn't load is left out: saying "No category" would be wrong.
  const name = category?.name ?? (t.categoryId ? null : "No category");
  const what = [bill && name === t.title ? null : name, bill && "Not pocket money"].filter(Boolean).join(" · ");
  const how = [paymentLabel(t.paymentMethod), when ?? clock(t.occurredAt, timeZone)].filter(Boolean).join(" · ");
  const body = (
    <>
      <span className="bead size-7" style={{ "--c": categoryColor(category?.color ?? null) } as React.CSSProperties} aria-hidden="true" />
      {/* In a narrow list the tags go under the name, so they never cut it short. */}
      <span className="flex min-w-0 flex-1 gap-x-3 gap-y-1 @max-[460px]/row:flex-col @min-[460px]/row:items-center">
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="wrap-anywhere line-clamp-2 text-small font-semibold">{t.title}</span>
        {/* On a phone there is no room for both, and why a bill isn't counted matters more than how it was paid. */}
        <span className={`truncate text-caption text-text2 ${bill ? "max-sm:whitespace-normal" : ""}`}>{what}{how && <span className={bill ? "max-sm:hidden" : ""}>{what && " · "}{how}</span>}</span>
      </span>
      <span className="flex flex-none flex-wrap items-center gap-1.5 empty:hidden @min-[460px]/row:justify-end">
        {flag === "draft" && <Tag tone="var(--past)">Draft</Tag>}
        {flag === "repeat-off" && <Tag icon="close" tone="var(--color-danger)">Repeat off</Tag>}
        {t.reviewStatus === "pending" && <Tag tone="var(--color-warning)">To review</Tag>}
        {saving && <Tag tone="var(--color-text2)">Saving…</Tag>}
        {t.source === "shared_sms" && <Tag icon="sms" tone="var(--color-primary)">SMS</Tag>}
        {t.source === "ai" && <Tag icon="ai" tone="var(--info)">AI</Tag>}
        {repeats && <Tag icon="repeat" tone="var(--color-success)">{repeats}</Tag>}
        {t.receiptPath && <span className="text-text2" role="img" aria-label="Has a receipt"><Icon name="receipt" size={18} /></span>}
      </span>
      </span>
      <span className={`num amt whitespace-nowrap text-right text-small font-semibold sm:min-w-[104px] ${t.type === "income" ? "text-success" : ""}`}>{signedMoney(t, currency)}</span>
    </>
  );
  const row = `@container/row flex min-h-[58px] w-full items-center gap-3 py-1.5 text-left ${selected ? "rounded-[14px] bg-(--pill) px-2.5 shadow-[inset_0_0_0_2px_var(--color-primary)]" : "border-t border-border"} ${fresh ? "pop" : ""}`;
  return onOpen && !saving ? (
    <button type="button" className={`${row} cursor-pointer`} aria-pressed={selected} data-tx={t.id} onClick={onOpen}>{body}</button>
  ) : (
    <div className={row}>{body}</div>
  );
}
