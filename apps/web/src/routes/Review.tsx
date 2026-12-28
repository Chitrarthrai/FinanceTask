import { useBudget, useCategories, useDecide, useDeleteTransaction, usePayees, useTransactions, useUndecide, useWaiting, type Transaction, type Waiting } from "@financetask/api";
import { errorText, formatMoney, parseAmount, shortDate } from "@financetask/core";
import { useMemo, useRef, useState, type CSSProperties, type FormEvent } from "react";
import { useSearchParams } from "react-router-dom";
import { any, NONE as EMPTY, useKept } from "../lib/kept";
import { useUndo } from "../lib/undo";
import { useOnline } from "../lib/useOnline";
import { useWide } from "../lib/useWide";
import { DemoBanner } from "../ui/Demo";
import { toInput, type Fields } from "../ui/entry";
import { Icon } from "../ui/Icon";
import { Shell } from "../ui/Shell";
import { LoadFailed, LoadingRows } from "../ui/States";
import { TransactionPanel } from "../ui/TransactionPanel";
import { ReviewCard, type Changes } from "./review/Card";
import { fromMessage, fromWaiting, type Item } from "./review/item";

const NONE: Transaction[] = [];
const NO_ITEMS: Item[] = [];

export function Review() {
  const wide = useWide();
  const online = useOnline();
  const budget = useBudget();
  const b = budget.data;
  const waiting = useWaiting();
  const categories = useCategories();
  const payees = usePayees();
  const month = useTransactions(b?.today.slice(0, 7) ?? new Date().toISOString().slice(0, 7));
  const decide = useDecide();
  const undecide = useUndecide();
  const remove = useDeleteTransaction();
  const undo = useUndo();
  const [params] = useSearchParams();
  const [pasted, setPasted] = useKept("review.pasted", NO_ITEMS, any);
  const [changes, setChanges] = useKept<Record<string, Changes>>("review.changes", EMPTY, any);
  const [chosen, setChosen] = useState<string | null>(params.get("id"));
  const [text, setText] = useKept<string>("review.text", "", any);
  const [failed, setFailed] = useState<{ id: string; why: string } | null>(null);
  const [spending, setSpending] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);

  const past = month.data ?? NONE;
  const timeZone = b?.timezone;
  // Pasted ones first: they are what the user is busy with.
  const items = useMemo(() => (timeZone ? [...pasted, ...(waiting.data ?? []).map((w) => fromWaiting(w, timeZone))] : []), [pasted, waiting.data, timeZone]);
  const at = Math.max(0, items.findIndex((i) => i.id === chosen));
  const item = items[at] as Item | undefined;
  const fieldsOf = (i: Item) => ({ ...i.start, ...changes[i.id] });
  const settled = past.filter((t) => t.reviewStatus === "approved" && (t.source === "shared_sms" || t.source === "ai")).length;

  const forget = (id: string) => setChanges((c) => { const next = { ...c }; delete next[id]; return next; });
  const next = (id: string) => {
    const i = items.findIndex((x) => x.id === id);
    const to = items[i + 1] ?? items[i - 1];
    setChosen(to?.id ?? null);
    setFailed(null);
    setTimeout(() => (heading.current ?? box.current)?.focus({ preventScroll: true }), 0);
  };
  const back = (i: Item, changed?: Changes) => {
    if (!i.waiting) setPasted((l) => [i, ...l.filter((x) => x.id !== i.id)]);
    if (changed) setChanges((c) => ({ ...c, [i.id]: changed }));
    setChosen(i.id);
  };

  const approve = async (i: Item, f: Fields) => {
    const checked = toInput(f, b!.today, b!.timezone, i.waiting ?? undefined);
    if (!("input" in checked)) return;
    const { input } = checked;
    const known = payees.data?.find((p) => p.upiId === i.upiId);
    const payee = i.upiId && payees.data && (known?.name !== input.title.trim() || known.categoryId !== input.categoryId) ? { upiId: i.upiId, name: input.title, categoryId: input.categoryId } : undefined;
    const kept = changes[i.id];
    setFailed(null);
    try {
      const { remembered } = await decide.mutateAsync(i.waiting ? { waiting: i.waiting, input, payee } : { waiting: null, input: { ...input, id: i.id }, payee });
      next(i.id);
      if (!i.waiting) setPasted((l) => l.filter((x) => x.id !== i.id));
      forget(i.id);
      undo.offer({
        title: `Added “${input.title.trim()}”`, amount: formatMoney(input.amount, b!.currency), detail: `On ${shortDate(f.date)}${remembered ? " · name remembered" : ""}`,
        run: async () => {
          if (i.waiting) await undecide.mutateAsync(i.waiting);
          else await remove.mutateAsync({ id: i.id, month: f.date.slice(0, 7) });
          // Deleted on the server under this id, so a second try needs a new one.
          back(i.waiting ? i : { ...i, id: crypto.randomUUID() }, i.waiting ? kept : { ...kept, ...f, chosen: true });
        },
      });
    } catch (e) { setFailed({ id: i.id, why: `Not added. ${errorText(e, "Try again.")}` }); }
  };
  const reject = async (i: Item) => {
    const kept = changes[i.id];
    setFailed(null);
    const title = i.start.title || "The message";
    if (!i.waiting) {
      next(i.id);
      setPasted((l) => l.filter((x) => x.id !== i.id));
      return undo.offer({ title: "Discarded the message", detail: "Nothing was added", run: async () => back(i, kept) });
    }
    try {
      await decide.mutateAsync({ waiting: i.waiting, input: null });
      next(i.id);
      undo.offer({ title: `Rejected “${title}”`, amount: formatMoney(i.waiting.amount, b!.currency), detail: "It won't be added", run: async () => { await undecide.mutateAsync(i.waiting as Waiting); back(i, kept); } });
    } catch (e) { setFailed({ id: i.id, why: `Not rejected. ${errorText(e, "Try again.")}` }); }
  };
  const read = (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return box.current?.focus();
    const i = fromMessage(crypto.randomUUID(), text.trim(), new Date(), b!.timezone, payees.data ?? [], past);
    setPasted((l) => [i, ...l]);
    setChosen(i.id);
    setText("");
    setTimeout(() => { heading.current?.focus(); heading.current?.scrollIntoView?.({ block: "center" }); }, 0);
  };

  const tag = (i: Item) => (i.missing.amount ? ["Can't read", "danger"] : i.missing.title || i.missing.date || !i.start.title ? ["Check it", "warning"] : i.waiting?.source === "ai" ? ["AI", "past"] : ["Ready", "success"]);
  const error = (!waiting.data && waiting.error) || (!categories.data && categories.error) || (!b && budget.error);
  const ready = b && waiting.data && categories.data;
  const paste = (
    <form onSubmit={read} className="glass flex flex-1 flex-col gap-3 p-5">
      <label className="flex flex-1 flex-col gap-2.5 font-semibold">Paste a bank SMS
        <textarea ref={box} className="field flex-1 font-normal" rows={wide ? 5 : 3} maxLength={1000} placeholder="e.g. HDFC Bank: Rs 450.00 debited from a/c **1234 to SWIGGY on 03-Dec" value={text} onChange={(e) => setText(e.target.value)} />
      </label>
      <button type="submit" className="btn btn-outline">Read it</button>
      <p className="text-caption text-text2">Read on this device. Only the fields you approve are saved, never the SMS.</p>
      <p className="border-t border-border pt-3 text-caption text-text2"><b className="font-semibold text-text">{items.length} waiting</b> · {settled} approved this month</p>
    </form>
  );

  return (
    <Shell kicker={wide ? "Money" : undefined} title={wide ? "Review" : "Money"} onAdd={() => setSpending(true)}>
      <DemoBanner />
      <p className="text-small text-text2">Bank messages and AI suggestions wait here. Nothing counts until you approve it.</p>
      {!ready ? (error || !online ? <LoadFailed what="what is waiting" error={error} onRetry={() => { void budget.refetch(); void waiting.refetch(); void categories.refetch(); }} /> : <LoadingRows what="what is waiting" rows={3} />) : (
        <div className="grid grid-cols-1 gap-5 max-lg:items-start lg:grid-cols-[340px_minmax(0,1fr)]">
          <div className="flex min-w-0 flex-col gap-5 max-lg:contents">
            {items.length > 1 && (
              <nav aria-label="Waiting" className="glass p-3 max-lg:order-1">
                <h2 className="flex min-h-9 items-center justify-between px-2 font-semibold">Waiting · {items.length}</h2>
                {items.map((i, n) => {
                  const [word, tone] = tag(i), f = fieldsOf(i), amount = parseAmount(f.amount);
                  return (
                    <button key={i.id} type="button" aria-current={n === at ? "true" : undefined} onClick={() => { setChosen(i.id); setFailed(null); }} className={`flex min-h-[60px] w-full cursor-pointer items-center gap-3 rounded-2xl px-3 text-left ${n === at ? "bg-(--pill) shadow-[inset_0_0_0_2px_var(--color-primary)]" : ""}`}>
                      <span className="flex min-w-0 flex-1 flex-col"><span className="truncate text-small font-semibold">{f.title.trim() || (i.missing.amount ? "Pasted message" : i.upiId ?? "No name")}{amount !== null && <> · <span className="num amt">{formatMoney(amount, b.currency)}</span></>}</span><span className="text-caption text-text2">{shortDate(f.date || b.today)}</span></span>
                      <span className="tag" style={{ "--tone": tone === "past" ? "var(--past)" : `var(--color-${tone})` } as CSSProperties}>{word}</span>
                    </button>
                  );
                })}
              </nav>
            )}
            <div className="min-w-0 max-lg:order-3 lg:flex lg:flex-1 lg:flex-col">{paste}</div>
          </div>
          <div className="min-w-0 max-lg:order-2">
            {item ? (
              <ReviewCard
                key={item.id} item={item} fields={fieldsOf(item)} position={`${at + 1} of ${items.length}`} headingRef={heading} categories={categories.data} past={past} today={b.today} currency={b.currency} timeZone={b.timezone}
                busy={decide.isPending} error={failed?.id === item.id ? failed.why : null}
                onChange={(c) => { setFailed(null); setChanges((all) => {
                  const now = { ...all[item.id], ...c }, next = { ...all, [item.id]: now };
                  // Typed back to what it was: nothing left to lose.
                  if (!now.chosen && (Object.keys(now) as (keyof Fields)[]).every((k) => now[k] === item.start[k] || now[k] === undefined || (k as string) === "chosen")) delete next[item.id];
                  return next;
                }); }} onApprove={(f) => void approve(item, f)} onReject={() => void reject(item)}
              />
            ) : (
              <section className="glass flex h-full flex-col items-start gap-2 p-[22px] lg:p-9">
                <span className="text-success"><Icon name="check" size={28} /></span>
                <h2 ref={heading} tabIndex={-1} className="font-display text-h2 font-semibold">Nothing to review</h2>
                <p className="text-small text-text2">Paste a bank SMS and it is read into a transaction for you to check. Nothing is added to your money without you.</p>
              </section>
            )}
          </div>
        </div>
      )}
      {spending && b && <TransactionPanel currency={b.currency} timeZone={b.timezone} onClose={() => setSpending(false)} />}
    </Shell>
  );
}
