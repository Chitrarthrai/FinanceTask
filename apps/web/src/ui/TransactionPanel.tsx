import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { useCategories, useCreateTransaction, useRepeats, useSetRepeat, useTransactions, useUpdateTransaction, type Transaction, useProfile } from "@financetask/api";
import { clock, errorText, formatMoney, fromMinor, guessCategory, nearDate, nextOccurrence, parseAmount, PAYMENT_METHODS, paymentLabel, shortDate, toLocalDate, toLocalTime, type CurrencyCode, type Frequency, type LocalDate } from "@financetask/core";
import { dayName, forType, ordinal, symbolOf, toInput, type Draft, type Fields } from "./entry";
import { Link } from "react-router-dom";
import { Icon } from "./Icon";
import { CategoryChips, PickSelect, PickTime, TypeSwitch } from "./Pick";
import { ReceiptSlot } from "./Receipt";
import { RepeatFailed, type FailedRepeat } from "./RepeatFailed";
import { MAC, notSaved } from "../lib/words";

export type EditValues = Omit<Fields, "categoryId"> & { categoryId: string | null | undefined; repeat: Frequency | null | undefined };

const FROM = { manual: null, shared_sms: ["sms", "From a shared SMS"], ai: ["ai", "Added by AI"], recurring: ["repeat", "Added by its repeat"] } as const;

/** Edit a transaction (beside the list when `inline`, otherwise a sheet), or add one on a phone. */
export function TransactionPanel({ editing, draft, kept, inline, defaultDate, currency, timeZone, onClose, onSaved, onKeep, onDelete, onViewReceipt }: {
  editing?: Transaction;
  draft?: Draft;
  /** Unsaved changes from the last time this row was open. */
  kept?: EditValues;
  inline?: boolean;
  defaultDate?: LocalDate;
  currency: CurrencyCode;
  timeZone: string;
  onClose: () => void;
  onSaved?: (t: Transaction) => void;
  /** Called with the unsaved changes, or null when there are none. */
  onKeep?: (v: EditValues | null) => void;
  onDelete?: (t: Transaction) => void;
  onViewReceipt?: (t: Transaction) => void;
}) {
  const id = useId();
  const today = toLocalDate(new Date(), timeZone);
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const amountRef = useRef<HTMLInputElement>(null);
  const entryId = useRef<string>(undefined); // the same for every try at saving one entry
  const categories = useCategories(), demo = useProfile().data?.isDemo;
  const repeats = useRepeats();
  const recent = useTransactions(today.slice(0, 7));
  const create = useCreateTransaction({ timeZone });
  const update = useUpdateTransaction();
  const repeat = useSetRepeat();
  const [opened] = useState(() => new Date());

  const at = editing ? new Date(editing.occurredAt) : opened;
  const rule = repeats.data?.find((r) => r.id === editing?.recurringRuleId && r.active);
  // `undefined` means "not touched": the category follows the guess, the repeat follows the rule.
  const base: EditValues = {
    type: editing?.type ?? "expense",
    amount: editing ? fromMinor(editing.amount).toFixed(2) : draft ? fromMinor(draft.amount).toFixed(2) : "",
    title: editing?.title ?? draft?.title ?? "",
    categoryId: editing ? editing.categoryId : undefined,
    date: editing ? toLocalDate(at, timeZone) : (draft?.date ?? defaultDate ?? toLocalDate(at, timeZone)),
    time: toLocalTime(at, timeZone),
    method: editing ? (editing.paymentMethod ?? "") : "upi",
    notes: editing?.notes ?? "",
    repeat: undefined,
  };
  const current = rule && rule.frequency !== "none" ? rule.frequency : null;
  const [changes, setChanges] = useState<Partial<EditValues>>(() => (kept ? kept : {}));
  const v = { ...base, ...changes };
  const latest = useRef(changes);
  const [tried, setTried] = useState(false);
  const [saved, setSaved] = useState(false);
  const [failed, setFailed] = useState<FailedRepeat | null>(null);

  const same = (a: EditValues, b: EditValues) =>
    a.type === b.type && (a.amount === b.amount || (parseAmount(a.amount) !== null && parseAmount(a.amount) === parseAmount(b.amount))) && a.title.trim() === b.title.trim() &&
    a.categoryId === b.categoryId && a.date === b.date && a.time === b.time && a.method === b.method && a.notes.trim() === b.notes.trim() && (a.repeat === undefined || a.repeat === current);
  const dirty = Boolean(editing) && !same(v, base);
  const set = (c: Partial<EditValues>) => {
    const next = { ...latest.current, ...c };
    latest.current = next;
    setChanges(next);
    setSaved(false);
    const full = { ...base, ...next };
    if (editing) onKeep?.(same(full, base) ? null : full);
  };

  const options = forType(categories.data ?? [], v.type);
  const categoryId = v.categoryId === undefined ? guessCategory(v.title, v.type, recent.data ?? [], options) : v.categoryId;
  const category = options.find((c) => c.id === categoryId);
  const adding = !editing;
  useEffect(() => {
    if (inline) heading.current?.focus({ preventScroll: true });
    else {
      dialog.current?.showModal();
      if (adding) amountRef.current?.focus();
    }
  }, [inline, adding]);
  // On a phone the categories are one long strip: bring the chosen one into view.
  useEffect(() => { dialog.current?.querySelector("fieldset .strip input:checked")?.closest("label")?.scrollIntoView?.({ block: "nearest", inline: "center" }); }, [options.length]);
  const every = v.repeat === undefined ? current : v.repeat;
  const next = every && (every === current ? rule!.nextDate : nextOccurrence({ frequency: every, anchorDate: v.date }, v.date > today ? v.date : today));
  const checked = toInput({ ...v, categoryId }, today, timeZone, editing);
  const wrong = tried && !("input" in checked) ? checked : null;
  const busy = create.isPending || update.isPending || repeat.isPending;
  const minor = parseAmount(v.amount);
  const income = v.type === "income";

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setTried(true);
    if (!("input" in checked)) return;
    const { input } = checked, sent = changes;
    const date = v.date;
    let tx: Transaction;
    try {
      tx = editing ? await update.mutateAsync({ id: editing.id, input }) : await create.mutateAsync({ ...input, id: (entryId.current ??= crypto.randomUUID()) });
    } catch {
      return; // shown below; the form keeps what was typed
    }
    // What was typed while it was being saved isn't saved yet, so it stays.
    const typedSince = () => Object.fromEntries(Object.entries(latest.current).filter(([k, x]) => x !== sent[k as keyof EditValues])) as Partial<EditValues>;
    if (every !== current) {
      try {
        await repeat.mutateAsync({ tx, input, date, today, every });
      } catch {
        if (!editing && every) return setFailed({ tx, input, date, every });
        // The rest is saved; only the repeat stays as an unsaved change.
        latest.current = { repeat: every, ...typedSince() };
        setChanges(latest.current);
        onSaved?.(tx);
        return;
      }
    }
    const left = typedSince();
    latest.current = left;
    setChanges(left);
    setTried(false);
    setSaved(true);
    if (Object.keys(left).length === 0) onKeep?.(null);
    onSaved?.(tx);
    if (!editing) onClose();
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) (e.currentTarget as HTMLFormElement).requestSubmit();
    else if (e.key === "Escape" && inline) onClose();
  };

  const noun = income ? "income" : "expense";
  const from = editing && FROM[editing.source];
  const status = busy ? "Saving…" : dirty ? "Edited · not saved" : saved ? "✓ Saved" : "";
  const form = failed ? <RepeatFailed failed={failed} today={today} currency={currency} onDone={onClose} /> : (
    <form onSubmit={submit} onKeyDown={onKeyDown} noValidate inert={adding && busy} className="flex flex-col gap-3.5">
      <div className="flex min-h-8 items-center gap-2">
        <h2 ref={heading} tabIndex={-1} id={`${id}-title`} className="mr-auto font-semibold">{editing ? "Edit transaction" : `New ${noun}`}</h2>
        <span role="status" className={`text-caption ${status.startsWith("✓") ? "text-success" : "text-text2"}`}>{status}</span>
        {!editing && <span className="text-caption text-text2">{dayName(v.date, today)} · {clock(at.toISOString(), timeZone)}</span>}
        <button type="button" className="round -my-1.5 -mr-2" aria-label="Close" onClick={onClose} disabled={busy}><Icon name="close" /></button>
      </div>
      {from && <p className="flex items-center gap-2 rounded-[14px] bg-(--pill) px-3 py-2.5 text-caption"><span className="text-primary"><Icon name={from[0]} size={18} /></span>{from[1]}</p>}

      <TypeSwitch name={`${id}-type`} value={v.type} onChange={(type) => set({ type, categoryId: editing ? null : undefined })} />

      <label className="label">
        Amount
        <span className={`flex items-baseline gap-1 text-text ${inline ? "border-b-2 border-primary" : `rounded-[18px] border-2 bg-(--field) px-3.5 py-1 ${wrong?.amount ? "border-danger" : "border-primary"}`}`}>
          <span className={`num whitespace-nowrap text-[26px] ${income ? "text-success" : "text-text2"}`} aria-hidden="true">{income ? "+" : ""}{symbolOf(currency)}</span>
          <input ref={amountRef} inputMode="decimal" autoComplete="off" placeholder="0" className={`num amt w-full min-w-0 bg-transparent font-bold leading-tight outline-none ${inline ? "text-[38px]" : "text-[32px]"}`} value={v.amount} onChange={(e) => set({ amount: e.target.value })} aria-invalid={Boolean(wrong?.amount)} aria-describedby={wrong?.amount ? `${id}-amount` : undefined} />
        </span>
        {editing && minor !== editing.amount && <span className="amt text-caption text-warning">● Changed · was {formatMoney(editing.amount, currency)}</span>}
      </label>
      {wrong?.amount && <p id={`${id}-amount`} role="alert" className="flex items-center gap-1.5 text-[13px] text-danger"><Icon name="warn" size={16} />{wrong.amount}</p>}

      <label className="label">
        Title
        <input className="field" maxLength={120} placeholder={editing ? undefined : income ? "e.g. freelance, refund" : "e.g. chai, auto, Zomato"} value={v.title} onChange={(e) => set({ title: e.target.value })} aria-invalid={Boolean(wrong?.title)} aria-describedby={wrong?.title ? `${id}-what` : undefined} />
      </label>
      {wrong?.title && <p id={`${id}-what`} role="alert" className="text-[13px] text-danger">{wrong.title}</p>}

      <fieldset className="min-w-0">
        <legend className="mb-1.5 text-[13px] font-medium text-text2">Category</legend>
        {categories.isError && !categories.data && <p className="text-[13px] text-danger">Couldn't load categories. You can still save without one.</p>}
        <CategoryChips name={`${id}-cat`} options={options} value={categoryId} onChange={(c) => set({ categoryId: c === null && v.categoryId === undefined ? categoryId : c })} className={inline ? "flex-wrap" : "strip -mx-4 px-4 py-1"} />
      </fieldset>

      {inline ? (
        <>
          <div className="grid grid-cols-2 gap-2.5">
            <label className="label">Date<input type="date" required className="field" max={editing && editing.localDate > today ? undefined : today} value={v.date} onChange={(e) => e.target.value && set({ date: e.target.value })} /></label>
            <label className="label">Time<input type="time" required className="field" value={v.time} onChange={(e) => e.target.value && set({ time: e.target.value })} /></label>
          </div>
          <label className="label">
            {income ? "Received by" : "Paid with"}
            <select className="field" value={v.method} onChange={(e) => set({ method: e.target.value })}><Methods now={v.method} /></select>
          </label>
        </>
      ) : (
        <div className="grid grid-cols-3 gap-2">
          <PickTime type="date" label="Date" className="justify-center" text={dayName(v.date, today)} value={v.date} max={today} onChange={(date) => set({ date })} />
          <PickTime type="time" label="Time" className="justify-center" text={clock(`1970-01-01T${v.time}:00Z`, "UTC")} value={v.time} onChange={(time) => set({ time })} />
          <PickSelect label={income ? "Received by" : "Paid with"} plain className="justify-center" text={paymentLabel(v.method || null) ?? "Not set"} value={v.method} onChange={(method) => set({ method })}><Methods now={v.method} /></PickSelect>
        </div>
      )}
      {wrong?.date && <p role="alert" className="text-[13px] text-danger">{wrong.date}</p>}

      {editing && demo && <p className="text-caption text-text2">Receipts are off in the demo: everyone trying it would see yours.</p>}
      {editing && !demo && onViewReceipt && <ReceiptSlot tx={editing} onView={() => onViewReceipt(editing)} />}

      <div className="flex flex-col gap-1.5">
        <label className="label">
          Repeat
          <select className="field" value={every ?? ""} onChange={(e) => set({ repeat: (e.target.value || null) as Frequency | null })}>
            <option value="">Doesn't repeat</option>
            {(current === "daily" || current === "weekly") && <option value={current}>{current === "daily" ? "Every day" : "Every week"}</option>}
            <option value="monthly">Every month on the {ordinal(v.date)}</option>
            <option value="yearly">Every year on {shortDate(v.date)}</option>
          </select>
        </label>
        {next && <span className="text-caption text-text2">Next on {nearDate(next, today)}.{every === current ? " Changes here don't change what the repeat adds." : ""}{rule && <> <Link className="link text-caption!" to="/repeats" state={{ repeat: rule.id }}>Manage this repeat</Link></>}</span>}
      </div>
      {editing && <label className="label">Notes<textarea className="field" rows={2} maxLength={500} placeholder="Optional" value={v.notes} onChange={(e) => set({ notes: e.target.value })} /></label>}

      {repeat.isError && dirty && <p role="alert" className="text-[13px] text-danger">Everything else is saved, but the repeat didn't change. {errorText(repeat.error, "Try again.")}</p>}
      {(create.error ?? update.error) && <p role="alert" className="text-[13px] text-danger">{notSaved(create.error ?? update.error)}</p>}
      {/* On a phone the header has scrolled away by now. */}
      {!inline && saved && !dirty && !busy && <p aria-hidden="true" className="text-center text-small font-semibold text-success">✓ Saved</p>}
      <div className="flex gap-2">
        <button type="submit" className="btn min-w-0 flex-1" disabled={busy}>
          {busy ? "Saving…" : editing ? <>Save changes{inline && <kbd className="kbd h-[22px]! border-current! px-1.5! text-current!" aria-hidden="true">{MAC ? "⌘" : "Ctrl "}↵</kbd>}</> : minor ? <span className="amt truncate">Add {formatMoney(minor, currency)}{every ? ` · ${every}` : category ? ` to ${category.name}` : ""}</span> : `Add ${noun}`}
        </button>
        {editing && onDelete && <button type="button" className="btn btn-outline text-danger!" disabled={busy} onClick={() => onDelete(editing)}>Delete</button>}
      </div>
      {editing && (inline || rule) && <p className="text-caption text-text2">{inline && "Delete works straight away, with a 6-second Undo. Esc closes and keeps an unsaved edit as a draft on this row. "}{rule && "Deleting this one doesn't stop its repeat: set Repeat to “Doesn't repeat” first."}</p>}
    </form>
  );
  if (inline) return <aside className="panel glass-overlay" aria-labelledby={`${id}-title`}>{form}</aside>;
  return (
    <dialog ref={dialog} className="panel glass-overlay" aria-labelledby={`${id}-title`} onClose={onClose} onCancel={(e) => busy && e.preventDefault()}>
      {form}
    </dialog>
  );
}

function Methods({ now }: { now: string }) {
  return (
    <>
      {[...new Set([...PAYMENT_METHODS, now])].filter(Boolean).map((m) => <option key={m} value={m}>{paymentLabel(m)}</option>)}
      <option value="">Not set</option>
    </>
  );
}
