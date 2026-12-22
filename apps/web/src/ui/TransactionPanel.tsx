import { useEffect, useRef, useState, type FormEvent } from "react";
import { receiptUrl, RECEIPT_TYPES, useApiClient, useCategories, useCreateTransaction, useRepeatMonthly, useUpdateTransaction, useUploadReceipt, type Category, type Transaction } from "@financetask/api";
import { errorText, fromLocalDateTime, fromMinor, PAYMENT_METHODS, parseAmount, paymentLabel, toLocalDate, toLocalTime, type CurrencyCode } from "@financetask/core";
import { categoryColor } from "../lib/format";
import { Icon } from "./Icon";

const forType = (categories: Category[], type: Transaction["type"]) =>
  categories.filter((c) => (c.kind === "income") === (type === "income"));

/** Add or edit a transaction. A page panel when `inline`, otherwise a dialog that opens on mount. */
export function TransactionPanel({ editing, draft, inline, savedAt, currency, timeZone, onClose, onSaved, onDelete }: {
  editing?: Transaction;
  draft?: { amount: number; title: string };
  inline?: boolean;
  savedAt?: string;
  currency: CurrencyCode;
  timeZone: string;
  onClose: () => void;
  onSaved?: () => void;
  onDelete?: (t: Transaction) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const categories = useCategories();
  const create = useCreateTransaction({ timeZone });
  const update = useUpdateTransaction();
  const upload = useUploadReceipt();
  const repeatRule = useRepeatMonthly();
  const client = useApiClient();
  const fileInput = useRef<HTMLInputElement>(null);
  // What already reached the server, so "try again" never does it twice.
  const done = useRef({ receipt: undefined as string | undefined, created: false });
  const [opened] = useState(() => (editing ? new Date(editing.occurredAt) : new Date()));

  const [type, setType] = useState(editing?.type ?? "expense");
  const [amount, setAmount] = useState(editing ? fromMinor(editing.amount).toFixed(2) : draft ? fromMinor(draft.amount).toFixed(2) : "");
  const [title, setTitle] = useState(editing?.title ?? draft?.title ?? "");
  const [categoryId, setCategoryId] = useState(editing?.categoryId ?? null);
  const [date, setDate] = useState(() => toLocalDate(opened, timeZone));
  const [time, setTime] = useState(() => toLocalTime(opened, timeZone));
  const [method, setMethod] = useState(editing?.paymentMethod ?? (editing ? "" : "upi"));
  const [notes, setNotes] = useState(editing?.notes ?? "");
  const [file, setFile] = useState<File | null>(null);
  const [monthly, setMonthly] = useState(false);
  const [receiptError, setReceiptError] = useState<string | null>(null);
  const [tried, setTried] = useState(false);

  useEffect(() => dialog.current?.showModal(), []);

  const openReceipt = async () => {
    setReceiptError(null);
    const tab = window.open("", "_blank"); // opened in the click, or the browser blocks it
    try {
      const url = await receiptUrl(client, editing!.receiptPath!);
      if (tab) {
        tab.opener = null;
        tab.location.href = url;
      }
    } catch (e) {
      tab?.close();
      setReceiptError(errorText(e, "Couldn't open the receipt"));
    }
  };

  const minor = parseAmount(amount);
  const busy = create.isPending || update.isPending || upload.isPending || repeatRule.isPending;
  const failure = upload.error ?? create.error ?? update.error;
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
      if (file && !done.current.receipt) done.current.receipt = await upload.mutateAsync(file);
      const full = { ...input, receiptPath: done.current.receipt };
      if (editing) await update.mutateAsync({ id: editing.id, input: full });
      else if (!done.current.created) {
        await create.mutateAsync(full);
        done.current.created = true;
      }
      if (monthly && !editing) await repeatRule.mutateAsync({ input, date });
      if (onSaved) onSaved();
      else onClose();
    } catch {
      // shown below from the mutation's error; the form keeps what was typed
    }
  };

  const noun = type === "income" ? "income" : "expense";
  const beads = forType(categories.data ?? [], type);
  const chosen = beads.find((c) => c.id === categoryId);
  const form = (
      <form onSubmit={submit} noValidate className="flex flex-col gap-3.5">
        <div className="flex min-h-8 items-center justify-between gap-2">
          <h2 id="panel-title" className="font-semibold">{editing ? "Edit transaction" : `New ${noun}`}</h2>
          {savedAt && !busy && <span role="status" className="ml-auto text-caption text-success">✓ Saved · {savedAt}</span>}
          {busy && <span role="status" className="ml-auto text-caption text-text2">◌ Saving…</span>}
          {(!inline || editing) && <button type="button" className="round -my-1.5 -mr-2" aria-label="Close" onClick={onClose} disabled={busy}><Icon name="close" /></button>}
        </div>

        <label className="label">
          Amount
          <span className="flex items-baseline gap-1 text-text">
            <span className="num text-[28px] text-text2" aria-hidden="true">{symbol}</span>
            <input autoFocus={!inline} inputMode="decimal" autoComplete="off" placeholder="0.00" className="num w-full min-w-0 border-b-2 border-primary bg-transparent text-[40px] font-bold leading-tight outline-none" value={amount} onChange={(e) => setAmount(e.target.value)} aria-invalid={amountError} aria-describedby={amountError ? "amount-error" : undefined} />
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

        <fieldset>
          <legend className="mb-1 text-[13px] font-medium text-text2">Category · <span className="text-text" aria-live="polite">{chosen?.name ?? "none"}</span></legend>
          {categories.isError && <p className="text-[13px] text-danger">Couldn't load categories. You can still save without one.</p>}
          <div className={`-mx-2 flex flex-wrap items-center ${beads.length > 6 ? "justify-between" : ""}`}>
            {beads.map((c) => (
              <label key={c.id} title={c.name} className="bead-pick grid size-11 cursor-pointer place-items-center">
                {/* Clicking the chosen one again clears it. */}
                <input type="checkbox" className="sr-only" aria-label={c.name} checked={categoryId === c.id} onChange={() => setCategoryId(categoryId === c.id ? null : c.id)} />
                <span className="bead" style={{ "--c": categoryColor(c.color) } as React.CSSProperties} aria-hidden="true" />
              </label>
            ))}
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
            {[...new Set([...PAYMENT_METHODS, method])].filter(Boolean).map((m) => <option key={m} value={m}>{paymentLabel(m)}</option>)}
            <option value="">Not set</option>
          </select>
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <input ref={fileInput} type="file" className="sr-only" tabIndex={-1} aria-label="Receipt file" accept={RECEIPT_TYPES.join(",")} onChange={(e) => { setFile(e.target.files?.[0] ?? null); done.current.receipt = undefined; upload.reset(); }} />
          <button type="button" className="chip max-w-56" onClick={() => fileInput.current?.click()}><span className="truncate">{file ? file.name : editing?.receiptPath ? "Replace receipt" : "Upload receipt"}</span></button>
          {editing?.receiptPath && <button type="button" className="chip" onClick={() => void openReceipt()}>View receipt</button>}
        </div>
        {receiptError && <p role="alert" className="text-[13px] text-danger">{receiptError}</p>}
        {!editing && (
          <label className="flex min-h-7 items-center justify-between text-[13px]">Repeat monthly<input type="checkbox" role="switch" className="switch" checked={monthly} onChange={(e) => setMonthly(e.target.checked)} /></label>
        )}
        <label className="label">Notes<textarea className="field" rows={2} maxLength={500} placeholder="Optional" value={notes} onChange={(e) => setNotes(e.target.value)} /></label>

        {repeatRule.isError && <p role="alert" className="text-[13px] text-danger">It's saved, but the monthly repeat isn't. {repeatRule.error.message}</p>}
        {failure && <p role="alert" className="text-[13px] text-danger">Not saved. {errorText(failure, "Check your connection and try again.")}</p>}
        <div className="flex gap-2">
          <button type="submit" className="btn flex-1" disabled={busy}>{busy ? "Saving…" : editing ? "Save" : `Add ${noun}`}</button>
          {editing && onDelete && <button type="button" className="btn btn-danger" disabled={busy} onClick={() => onDelete(editing)}>Delete</button>}
        </div>
      </form>
  );
  if (inline) return <aside className="panel glass-overlay" aria-labelledby="panel-title">{form}</aside>;
  return (
    <dialog ref={dialog} className="panel glass-overlay" aria-labelledby="panel-title" onClose={onClose} onCancel={(e) => busy && e.preventDefault()}>
      {form}
    </dialog>
  );
}
