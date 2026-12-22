import { useEffect, useRef, useState, type FormEvent } from "react";
import { useCategories, useCreateTransaction, useUpdateTransaction, type Category, type Transaction } from "@financetask/api";
import { fromLocalDateTime, fromMinor, toLocalDate, toLocalTime, toMinor, type CurrencyCode } from "@financetask/core";
import { categoryColor, errorText } from "../lib/format";
import { Icon } from "./Icon";

const METHODS = ["UPI", "Cash", "Card", "Bank transfer"];

/** Rupees as typed ("1,250.50") to paise; null when it isn't a positive amount with at most 2 decimals. */
export function parseAmount(text: string): number | null {
  const plain = text.replace(/[,\s]/g, "");
  if (!/^\d{1,10}(\.\d{1,2})?$/.test(plain)) return null;
  const minor = toMinor(plain);
  return minor > 0 ? minor : null;
}

const forType = (categories: Category[], type: Transaction["type"]) =>
  categories.filter((c) => (c.kind === "income") === (type === "income"));

/** Add or edit a transaction. Mount it to open it. */
export function TransactionPanel({ editing, currency, timeZone, onClose, onDelete }: {
  editing?: Transaction;
  currency: CurrencyCode;
  timeZone: string;
  onClose: () => void;
  onDelete?: (t: Transaction) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const categories = useCategories();
  const create = useCreateTransaction({ timeZone });
  const update = useUpdateTransaction();
  const [opened] = useState(() => (editing ? new Date(editing.occurredAt) : new Date()));

  const [type, setType] = useState(editing?.type ?? "expense");
  const [amount, setAmount] = useState(editing ? String(fromMinor(editing.amount)) : "");
  const [title, setTitle] = useState(editing?.title ?? "");
  const [categoryId, setCategoryId] = useState(editing?.categoryId ?? null);
  const [date, setDate] = useState(() => toLocalDate(opened, timeZone));
  const [time, setTime] = useState(() => toLocalTime(opened, timeZone));
  const [method, setMethod] = useState(editing?.paymentMethod ?? "UPI");
  const [notes, setNotes] = useState(editing?.notes ?? "");
  const [tried, setTried] = useState(false);

  useEffect(() => dialog.current?.showModal(), []);

  const minor = parseAmount(amount);
  const busy = create.isPending || update.isPending;
  const failure = create.error ?? update.error;
  const amountError = tried && minor === null;
  const titleError = tried && !title.trim();
  const symbol = new Intl.NumberFormat("en-IN", { style: "currency", currency }).formatToParts(0).find((p) => p.type === "currency")?.value;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (minor === null || !title.trim() || !date || !time) return;
    // An untouched date and time keep their original seconds.
    const untouched = editing && date === toLocalDate(opened, timeZone) && time === toLocalTime(opened, timeZone);
    const input = {
      type,
      amount: minor,
      title,
      categoryId,
      occurredAt: untouched ? opened.toISOString() : fromLocalDateTime(date, time, timeZone),
      paymentMethod: method || undefined,
      notes: notes.trim() || undefined,
    };
    try {
      if (editing) await update.mutateAsync({ id: editing.id, input });
      else await create.mutateAsync(input);
      onClose();
    } catch {
      // shown below from the mutation's error; the form keeps what was typed
    }
  };

  const noun = type === "income" ? "income" : "expense";
  return (
    <dialog ref={dialog} className="panel glass-overlay" aria-labelledby="panel-title" onClose={onClose} onCancel={(e) => busy && e.preventDefault()}>
      <form onSubmit={submit} noValidate className="flex flex-col gap-3.5">
        <div className="flex items-center justify-between">
          <h2 id="panel-title" className="font-semibold">{editing ? "Edit transaction" : `New ${noun}`}</h2>
          <button type="button" className="round" aria-label="Close" onClick={onClose} disabled={busy}><Icon name="close" /></button>
        </div>

        <label className="label">
          Amount
          <span className="flex items-baseline gap-2 border-b-2 border-primary pb-1 text-text">
            <span className="num text-h2 text-text2" aria-hidden="true">{symbol}</span>
            <input autoFocus inputMode="decimal" autoComplete="off" placeholder="0.00" className="num w-full min-w-0 bg-transparent text-[40px] font-bold leading-tight outline-none" value={amount} onChange={(e) => setAmount(e.target.value)} aria-invalid={amountError} aria-describedby={amountError ? "amount-error" : undefined} />
          </span>
        </label>
        {amountError && <p id="amount-error" className="text-[13px] text-danger">Enter an amount above 0, with up to 2 decimals</p>}

        <fieldset className="seg glass" style={{ borderRadius: 999 }}>
          <legend className="sr-only">Type</legend>
          {(["expense", "income"] as const).map((t) => (
            <label key={t}>
              <input type="radio" name="type" className="sr-only" checked={type === t} onChange={() => { setType(t); setCategoryId(null); }} />
              {t === "expense" ? "Expense" : "Income"}
            </label>
          ))}
        </fieldset>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-[13px] font-medium text-text2">Category</legend>
          {categories.isError && <p className="text-[13px] text-danger">Couldn't load categories. You can still save without one.</p>}
          <div className="flex flex-wrap gap-2">
            {forType(categories.data ?? [], type).map((c) => (
              <label key={c.id} className="chip">
                <input type="radio" name="category" className="sr-only" checked={categoryId === c.id} onChange={() => setCategoryId(c.id)} />
                <span className="bead size-4" style={{ "--c": categoryColor(c.color) } as React.CSSProperties} aria-hidden="true" />
                {c.name}
              </label>
            ))}
            <label className="chip">
              <input type="radio" name="category" className="sr-only" checked={categoryId === null} onChange={() => setCategoryId(null)} />
              None
            </label>
          </div>
        </fieldset>

        <label className="label">
          Title
          <input className="field" maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} aria-invalid={titleError} aria-describedby={titleError ? "title-error" : undefined} />
        </label>
        {titleError && <p id="title-error" className="text-[13px] text-danger">Give it a short title</p>}

        <div className="grid grid-cols-2 gap-2.5">
          <label className="label">Date<input type="date" required className="field" value={date} onChange={(e) => setDate(e.target.value)} /></label>
          <label className="label">Time<input type="time" required className="field" value={time} onChange={(e) => setTime(e.target.value)} /></label>
        </div>

        <label className="label">
          {type === "income" ? "Received by" : "Paid with"}
          <select className="field" value={method} onChange={(e) => setMethod(e.target.value)}>
            {[...new Set([...METHODS, method])].filter(Boolean).map((m) => <option key={m}>{m}</option>)}
            <option value="">Not set</option>
          </select>
        </label>
        <label className="label">Notes<textarea className="field" rows={2} maxLength={500} placeholder="Optional" value={notes} onChange={(e) => setNotes(e.target.value)} /></label>

        {failure && <p role="alert" className="text-[13px] text-danger">Not saved. {errorText(failure, "Check your connection and try again.")}</p>}
        <div className="flex gap-2">
          <button type="submit" className="btn flex-1" disabled={busy}>{busy ? "Saving…" : editing ? "Save" : `Add ${noun}`}</button>
          {editing && onDelete && <button type="button" className="btn btn-danger" disabled={busy} onClick={() => onDelete(editing)}>Delete</button>}
        </div>
      </form>
    </dialog>
  );
}
