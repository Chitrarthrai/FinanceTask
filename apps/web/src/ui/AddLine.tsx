import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { useCreateTransaction, useSetRepeat, type Category, type Transaction } from "@financetask/api";
import { formatMoney, formatMoneyShort, fromMinor, guessCategory, nextOccurrence, PAYMENT_METHODS, paymentLabel, shortDate, toLocalDate, toLocalTime, type CurrencyCode, type Frequency, type LocalDate } from "@financetask/core";
import { categoryColor } from "../lib/format";
import { dayName, forType, ordinal, symbolOf, toInput, type Draft, type EntryType } from "./entry";
import { Icon } from "./Icon";
import { CategoryChips, PickSelect, PickTime, TypeSwitch } from "./Pick";
import type { FailedRepeat } from "./RepeatFailed";
import { useLostEntries, type Lost, type Typed } from "../lib/lostEntries";
import { useLeaveWarning } from "../lib/useLeaveWarning";
import { notSaved } from "../lib/words";

export interface Start { type: EntryType; draft?: Draft }

/** Desktop: add from the top of the page without opening anything. Amount, what it was, Enter. */
export function AddLine({ start, onStarted, categories, past, spent, defaultDate, hint, currency, timeZone, onAdded, onRepeatFailed }: {
  /** A new object focuses the amount, and fills in the draft if there is one. */
  start: Start | null;
  /** The start was used, so it can never be applied a second time. */
  onStarted: () => void;
  categories: Category[];
  /** Newest first: where the category guess comes from. */
  past: Transaction[];
  /** Spent this month, by category. */
  spent: Map<string | null, number>;
  /** Where new rows go when it isn't today: the last day of a past month. */
  defaultDate?: LocalDate;
  hint: string;
  currency: CurrencyCode;
  timeZone: string;
  onAdded: (t: Transaction) => void;
  onRepeatFailed: (f: FailedRepeat) => void;
}) {
  const id = useId();
  const create = useCreateTransaction({ timeZone });
  const repeat = useSetRepeat();
  const amountRef = useRef<HTMLInputElement>(null);
  const entryId = useRef<string>(undefined); // the same for every try at saving one entry
  const [type, setType] = useState<EntryType>("expense");
  const [amount, setAmount] = useState("");
  const [title, setTitle] = useState("");
  const [picked, setPicked] = useState<string | null>(); // undefined: follow the guess
  const [pickedDate, setDate] = useState<LocalDate>(); // undefined: follow the month on screen
  const [method, setMethod] = useState("upi");
  const [every, setEvery] = useState<Frequency | null>(null);
  const [panel, setPanel] = useState<"category" | "repeat" | null>(null);
  const [tried, setTried] = useState(false);
  const [added, setAdded] = useState("");
  const [problem, setProblem] = useState<unknown>(null); // why the entry on the line didn't get through

  const [seen, setSeen] = useState<Start | null>(null);
  if (start !== seen) {
    setSeen(start);
    if (start) {
      if (start.type !== type) { setType(start.type); setPicked(undefined); }
      if (start.draft) { setAmount(fromMinor(start.draft.amount).toFixed(2)); setTitle(start.draft.title); setPicked(undefined); setDate(start.draft.date); setAdded(""); }
    }
  }
  useEffect(() => {
    if (!start) return;
    amountRef.current?.focus();
    onStarted();
  }, [start, onStarted]);
  // Opening the choices moves into them; otherwise Tab would reach "Add" first.
  const choices = useRef<HTMLFieldSetElement>(null);
  useEffect(() => { if (panel) (choices.current?.querySelector<HTMLElement>("input:checked") ?? choices.current?.querySelector("input"))?.focus(); }, [panel]);
  const [month, setMonth] = useState(defaultDate);
  if (month !== defaultDate) {
    setMonth(defaultDate);
    setDate(undefined);
    setAdded("");
  }

  // Read from the clock each time: a page left open past midnight must not file things under yesterday.
  const today = toLocalDate(new Date(), timeZone);
  const date = pickedDate ?? defaultDate ?? today;
  const options = forType(categories, type);
  const guess = guessCategory(title, type, past, categories);
  const categoryId = picked === undefined ? guess : picked;
  const category = options.find((c) => c.id === categoryId);
  const busy = create.isPending || repeat.isPending;
  const income = type === "income";
  const started = Boolean(amount || title);
  const checked = toInput({ type, amount, title, categoryId, date, time: toLocalTime(new Date(), timeZone), method, notes: "" }, today, timeZone);
  const wrong = tried && !("input" in checked) ? checked : null;
  const next = (frequency: Frequency) => nextOccurrence({ frequency, anchorDate: date }, today);

  const clear = () => { entryId.current = undefined; setDate(undefined); setAmount(""); setTitle(""); setPicked(undefined); setEvery(null); setPanel(null); setTried(false); setProblem(null); };
  const typed = useRef(false);
  useEffect(() => { typed.current = started; }, [started]);
  const [lost, setLost] = useLostEntries();
  const putBack = ({ entry: x, why }: Lost) => { entryId.current = x.id; setType(x.type); setMethod(x.method); setDate(x.date); setAmount(x.amount); setTitle(x.title); setPicked(x.picked); setEvery(x.every); setProblem(why ?? null); };
  const onLine = (): Typed => ({ id: (entryId.current ??= crypto.randomUUID()), type, method, date: pickedDate, amount, title, picked, every });
  // One that failed and is back on the line goes with the others when the page is left.
  const left = useRef<Lost | null>(null), here = useRef(true);
  useEffect(() => { left.current = problem != null && started ? { entry: onLine(), why: problem } : null; });
  useEffect(() => {
    here.current = true;
    return () => { here.current = false; const x = left.current; if (x) setLost((l) => [...l, x]); };
  }, [setLost]);
  useLeaveWarning(problem != null && started);
  /** Changes places with what is on the line now, so neither is lost. */
  const bringBack = (x: Lost) => {
    const now: Lost[] = started ? [{ entry: onLine(), why: problem ?? undefined }] : [];
    setLost(lost.flatMap((l) => (l === x ? now : [l])));
    putBack(x);
    amountRef.current?.focus();
  };
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setTried(true);
    setAdded("");
    if (!("input" in checked)) return;
    const sent = onLine(), input = { ...checked.input, id: sent.id };
    // The line is free for the next one at once, so nothing typed while this one is saved is lost.
    clear();
    amountRef.current?.focus();
    let tx: Transaction;
    try {
      tx = await create.mutateAsync(input);
    } catch (why) {
      if (typed.current || !here.current) setLost((l) => [...l, { entry: sent, why }]); else putBack({ entry: sent, why });
      return; // shown below
    }
    onAdded(tx);
    setAdded(`Added ${tx.title} · ${formatMoney(tx.amount, currency)}`);
    if (!every) return;
    try {
      await repeat.mutateAsync({ tx, input, date, today, every });
    } catch {
      onRepeatFailed({ tx, input, date, every });
    }
  };

  return (
    <form
      onSubmit={submit} noValidate aria-label="Add a transaction" className={`glass-raised flex flex-col gap-2.5 px-4 py-3.5 ${started ? "border-primary!" : ""}`}
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        if (panel) { setPanel(null); e.currentTarget.querySelector<HTMLElement>("[aria-expanded=true]")?.focus(); }
        else { clear(); setAdded(""); }
      }}
    >
      <div className="flex gap-2.5">
        <label className="field flex w-[150px]! flex-none items-center gap-0.5 px-3!" data-invalid={Boolean(wrong?.amount)}>
          <span className={`num whitespace-nowrap text-[20px] ${income ? "text-success" : "text-text2"}`} aria-hidden="true">{income ? "+" : ""}{symbolOf(currency)}</span>
          <input ref={amountRef} aria-label="Amount" inputMode="decimal" autoComplete="off" placeholder="0" className="num amt w-full min-w-0 bg-transparent text-[24px] font-bold outline-none" value={amount} onChange={(e) => setAmount(e.target.value)} aria-invalid={Boolean(wrong?.amount)} aria-describedby={wrong ? `${id}-wrong` : undefined} />
        </label>
        <input aria-label={income ? "Where from?" : "What was it?"} placeholder={income ? "Where from?  e.g. freelance, refund" : "What was it?  e.g. chai, auto, Zomato"} className="field min-w-0 flex-1" maxLength={120} autoComplete="off" value={title} onChange={(e) => setTitle(e.target.value)} aria-invalid={Boolean(wrong?.title)} aria-describedby={wrong ? `${id}-wrong` : undefined} />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <TypeSwitch name={`${id}-type`} value={type} onChange={(t) => { setType(t); setPicked(undefined); }} className="w-[180px]" />
        <button type="button" className="cp square" aria-expanded={panel === "category"} aria-label={`Category: ${category?.name ?? "none"}`} onClick={() => setPanel(panel === "category" ? null : "category")}>
          <span className="bead size-4" style={{ "--c": category ? categoryColor(category.color) : "var(--color-muted)" } as React.CSSProperties} aria-hidden="true" />
          {category && <Icon name="check" size={14} />}{category?.name ?? "Category"}<Icon name="down" size={14} />
        </button>
        <PickTime type="date" label="Date" className="square" text={dayName(date, today)} value={date} max={today} onChange={setDate} />
        <PickSelect label={income ? "Received by" : "Paid with"} plain className="square" text={paymentLabel(method || null) ?? "Not set"} value={method} onChange={setMethod}>
          {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{paymentLabel(m)}</option>)}
          <option value="">Not set</option>
        </PickSelect>
        <button type="button" className="cp square" aria-expanded={panel === "repeat"} data-on={every !== null} onClick={() => setPanel(panel === "repeat" ? null : "repeat")}><Icon name="repeat" size={16} />{every === "yearly" ? "Every year" : every ? "Every month" : "Doesn't repeat"}</button>
        <button type="submit" className="btn ml-auto" disabled={busy}>{busy ? "Adding…" : income ? "Add income" : "Add expense"}<kbd className="kbd h-[22px]! border-current! px-1.5! text-current!" aria-hidden="true">↵</kbd></button>
      </div>

      {panel === "category" && (
        <fieldset ref={choices} className="glass-overlay flex flex-col gap-2.5 rounded-[20px]! p-3.5">
          <legend className="sr-only">Category</legend>
          <div className="flex items-center justify-between gap-3"><b className="text-small font-semibold" aria-hidden="true">Category</b><span className="truncate text-caption text-text2">{guess && picked === undefined ? `Suggested from “${title.trim()}” · ` : ""}← → to move</span></div>
          <CategoryChips name={`${id}-cat`} options={options} value={categoryId} onChange={(c) => setPicked(c === null && picked === undefined ? guess : c)}
            note={(c) => c.monthlyLimit === null ? null : (([left]) => left >= 0 ? `${formatMoneyShort(left, currency)} left` : `${formatMoneyShort(-left, currency)} over`)([c.monthlyLimit - (spent.get(c.id) ?? 0)])} />
        </fieldset>
      )}
      {panel === "repeat" && (
        <fieldset ref={choices} className="glass-overlay flex flex-col gap-2 rounded-[20px]! p-3.5">
          <legend className="sr-only">Repeat this {type}</legend>
          <b className="text-small font-semibold" aria-hidden="true">Repeat this {type}</b>
          {([
            [null, "Doesn't repeat", "Just this once"],
            ["monthly", "Every month", `On the ${ordinal(date)} · next ${dayName(next("monthly"), today)}`],
            ["yearly", "Every year", `On ${shortDate(date)} · next in ${next("yearly").slice(0, 4)}`],
          ] as const).map(([value, name, detail]) => (
            <label key={name} className="cp h-[52px]! rounded-[14px]!" data-on={every === value}>
              <input type="radio" name={`${id}-repeat`} aria-label={`${name}. ${detail}`} checked={every === value} onChange={() => setEvery(value)} />
              {every === value && <Icon name="check" size={16} />}
              <span className="flex flex-col leading-tight"><span>{name}</span><span className="text-caption font-normal text-text2">{detail}</span></span>
            </label>
          ))}
        </fieldset>
      )}

      {wrong && <p id={`${id}-wrong`} role="alert" className="flex items-center gap-1.5 text-[13px] text-danger"><Icon name="warn" size={16} />{wrong.amount ?? wrong.title ?? wrong.date}</p>}
      {problem != null && <p role="alert" className="text-[13px] text-danger">{notSaved(problem)}</p>}
      {lost.map((l) => <p key={l.entry.id} role="alert" className="text-[13px] text-danger">“{l.entry.title}” · <span className="amt">{symbolOf(currency)}{l.entry.amount}</span>: {l.why === undefined ? "Not added yet." : notSaved(l.why)} <button type="button" className="link" disabled={busy} onClick={() => bringBack(l)}>Bring it back</button></p>)}
      <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1.5 text-caption text-text2">
        {added && !started ? <span role="status" className="font-semibold text-success">✓ <span className="amt">{added}</span></span> : null}
        {[["N", "new expense"], ["I", "new income"], ["↵", "adds"], ["Esc", "clears"]].map(([k, l]) => <span key={k} className="flex items-center gap-1.5 max-lg:hidden"><kbd className="kbd h-[22px]! px-1.5! text-[11px]!">{k}</kbd>{l}</span>)}
        <span>{hint}</span>
      </div>
    </form>
  );
}
