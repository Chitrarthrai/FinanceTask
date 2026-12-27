import { useTwins, type Category, type Transaction } from "@financetask/api";
import { clock, dayTitle, formatMoney, guessCategory, parseAmount, PAYMENT_METHODS, paymentLabel, shortDate, type CurrencyCode, type LocalDate } from "@financetask/core";
import { useId, useState, type CSSProperties, type FormEvent, type ReactNode, type Ref } from "react";
import { Link } from "react-router-dom";
import { forType, symbolOf, toInput, type Fields } from "../../ui/entry";
import { Icon } from "../../ui/Icon";
import { TypeSwitch } from "../../ui/Pick";
import type { Item } from "./item";

/** What was changed by hand. `chosen`: the category was picked, so it isn't guessed any more. */
export type Changes = Partial<Fields> & { chosen?: boolean };

const Flag = ({ tone, children }: { tone: string; children: ReactNode }) => <span className="tag" style={{ "--tone": tone } as CSSProperties}>{children}</span>;
const BAD = "var(--color-danger)", CARE = "var(--color-warning)", NOTE = "var(--past)";
const Banner = ({ tone, icon, title, children }: { tone: string; icon: "warn" | "repeat" | "sms"; title: ReactNode; children: ReactNode }) => (
  <div role="note" className="flex gap-3 rounded-2xl border p-3.5 text-small" style={{ borderColor: `color-mix(in srgb, ${tone} 45%, transparent)`, background: `color-mix(in srgb, ${tone} 10%, transparent)` }}>
    <span style={{ color: tone }}><Icon name={icon} /></span><span className="wrap-anywhere min-w-0"><b className="font-semibold">{title}</b><span className="block text-text2">{children}</span></span>
  </div>
);
const Label = ({ children, flag }: { children: ReactNode; flag?: ReactNode }) => <span className="flex min-h-[22px] items-center justify-between gap-x-1">{children}{flag}</span>;

/** One message, what was read from it, and the decision. */
export function ReviewCard({ item, fields: f, position, headingRef, categories, past, today, currency, timeZone, busy, error, onChange, onApprove, onReject }: {
  item: Item; fields: Fields & { chosen?: boolean }; position: string; headingRef: Ref<HTMLHeadingElement>; categories: Category[]; past: Transaction[]; today: LocalDate; currency: CurrencyCode; timeZone: string; busy: boolean; error: string | null;
  onChange: (c: Changes) => void; onApprove: (f: Fields) => void; onReject: () => void;
}) {
  const id = useId();
  const [tried, setTried] = useState(false);
  const options = forType(categories, f.type);
  const guess = f.chosen || f.categoryId ? null : guessCategory(f.title, f.type, past, options);
  const categoryId = f.categoryId && options.some((c) => c.id === f.categoryId) ? f.categoryId : guess;
  const amount = parseAmount(f.amount);
  const checked = toInput({ ...f, categoryId }, today, timeZone, item.waiting ?? undefined);
  const wrong = tried && !("input" in checked) ? checked : null;
  const twin = useTwins(amount !== null && f.date ? { type: f.type, amount, date: f.date } : null).data?.find((t) => t.id !== item.id);
  const unread = item.missing.amount;
  const unnamed = item.upiId !== null && item.start.title === "";
  const kick = item.waiting?.source === "ai" ? "AI proposal · from Assistant" : item.waiting ? "Shared bank SMS" : "Pasted bank SMS";
  const submit = (e: FormEvent) => { e.preventDefault(); setTried(true); if (!busy && "input" in checked) onApprove({ ...f, categoryId }); };
  const approve = <button type="submit" className={`btn ${twin ? "btn-outline" : "flex-1"}`} disabled={busy}>{busy ? "Saving…" : twin ? "Different one · add it" : unread ? "Add with these details" : "Approve"}</button>;
  const reject = <button type="button" className={`btn ${twin ? "flex-1" : "btn-outline"}`} disabled={busy} onClick={onReject}>{twin ? "Same one · reject this" : item.waiting ? "Reject" : "Discard"}</button>;

  return (
    <section aria-label={kick} className="glass-raised p-5 lg:h-full" style={item.waiting?.source === "ai" ? { borderColor: NOTE } : undefined}>
      <form onSubmit={submit} noValidate className="flex h-full flex-col gap-4">
        <div className="flex flex-wrap items-baseline gap-x-3">
          <p className="mr-auto font-mono text-[12px] font-bold uppercase" style={{ color: item.waiting?.source === "ai" ? NOTE : "var(--color-primary)" }}>{kick}</p><span className="text-caption text-text2">{position}</span>
          <h2 ref={headingRef} tabIndex={-1} className="wrap-anywhere basis-full font-display text-h2 font-semibold outline-none">{unread && amount === null ? "This message needs you" : <>{f.title.trim() || "No name yet"}{amount !== null && <> · <span className="num amt">{formatMoney(amount, currency)}</span></>}</>}</h2>
        </div>
        {item.text && <figure className="rounded-xl bg-(--track) p-3"><figcaption className="mb-1 text-caption text-text2">{item.waiting?.source === "ai" ? "What you asked" : "The message"}</figcaption><blockquote className="amt wrap-anywhere whitespace-pre-wrap font-mono text-[13px]">{item.text}</blockquote></figure>}
        {twin ? <Banner tone={CARE} icon="repeat" title={<>You already have <span className="amt">{formatMoney(twin.amount, currency)}</span> · {twin.title} on {shortDate(twin.localDate)}</>}>{twin.source === "manual" ? "Typed by hand" : "Added"} for {clock(twin.occurredAt, timeZone)}. If it is the same one, reject this so it isn't counted twice. <Link className="link" to={`/transactions?month=${twin.localDate.slice(0, 7)}`} state={{ openId: twin.id }}>Open that one</Link></Banner>
          : unread ? <Banner tone={BAD} icon="warn" title="Couldn't find a payment in this message">If it is one, fill in the rest by hand. Nothing is added until you do.</Banner>
          : unnamed ? <Banner tone={NOTE} icon="sms" title="It has a UPI ID, not a name">{item.upiId}. Give it a name you'll recognise, and next time this UPI ID gets it by itself.</Banner> : null}
        <TypeSwitch name={`${id}-type`} value={f.type} onChange={(type) => onChange({ type, categoryId: null, chosen: false })} className="sm:max-w-[300px]" />
        <div className="grid grid-cols-1 gap-3 min-[380px]:grid-cols-2 xl:grid-cols-3">
          <label className="label"><Label flag={item.missing.amount && <Flag tone={BAD}>Missing</Flag>}>Amount</Label>
            <span className="field flex items-center gap-1" aria-invalid={Boolean(wrong?.amount)}><span aria-hidden="true">{symbolOf(currency)}</span><input className="num amt w-full min-w-0 bg-transparent font-medium outline-none" inputMode="decimal" autoComplete="off" placeholder="0.00" aria-label="Amount" aria-invalid={Boolean(wrong?.amount)} aria-describedby={`${id}-wrong`} value={f.amount} onChange={(e) => onChange({ amount: e.target.value })} /></span>
          </label>
          <label className="label"><Label flag={item.missing.title ? <Flag tone={BAD}>Missing</Flag> : unnamed && <Flag tone={NOTE}>Not sure</Flag>}>{f.type === "income" ? "From" : "Shop or person"}</Label>
            <input className="field" autoComplete="off" maxLength={80} aria-label={f.type === "income" ? "From" : "Shop or person"} placeholder={unnamed ? "e.g. Chai stall near office" : "Who was it?"} aria-invalid={Boolean(wrong?.title)} aria-describedby={`${id}-wrong`} value={f.title} onChange={(e) => onChange({ title: e.target.value })} />
          </label>
          <label className="label"><Label flag={item.missing.date && <Flag tone={CARE}>Assumed</Flag>}>Date</Label>
            <input type="date" className="field" aria-label="Date" max={today} aria-invalid={Boolean(wrong?.date)} aria-describedby={`${id}-wrong`} value={f.date} onChange={(e) => onChange({ date: e.target.value })} />
          </label>
          <label className="label"><Label flag={guess && <Flag tone={CARE}>Guessed</Flag>}>Category</Label>
            <select className="field" aria-label="Category" value={categoryId ?? ""} onChange={(e) => onChange({ categoryId: e.target.value || null, chosen: true })}><option value="">No category</option>{options.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
          </label>
          <label className="label"><Label>Paid with</Label>
            <select className="field" value={f.method} onChange={(e) => onChange({ method: e.target.value })}><option value="">Not said</option>{[...PAYMENT_METHODS, ...(f.method && !(PAYMENT_METHODS as readonly string[]).includes(f.method) ? [f.method] : [])].map((m) => <option key={m} value={m}>{paymentLabel(m)}</option>)}</select>
          </label>
        </div>
        <div id={`${id}-wrong`} role="alert" className="text-caption text-danger empty:hidden">{wrong ? [wrong.amount, wrong.title, wrong.date].filter(Boolean).map((w) => w!.replace(/\.$/, "")).join(". ") : error}</div>
        <div className="mt-auto flex flex-wrap gap-2">{twin ? <>{reject}{approve}</> : <>{approve}{reject}</>}</div>
        <p className="text-caption text-text2">{f.date && f.date !== today ? `It goes into ${dayTitle(f.date, today).replace(" · ", ", ")}. ` : ""}{item.waiting ? "Rejecting only takes it off this list." : "The message stays on this device. Only the fields are saved."}</p>
      </form>
    </section>
  );
}
