import { useBudget, useCategories, useChangeRepeat, useRepeats, type Repeat, type RepeatChange } from "@financetask/api";
import { addDays, amountAdvice, errorText, formatMoney, fromMinor, longDate, nearDate, nextOccurrence, nth, parseAmount, shortDate, type Frequency, type LocalDate } from "@financetask/core";
import { useRef, useState, type CSSProperties, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { categoryColor } from "../lib/format";
import { any, NONE, useKept } from "../lib/kept";
import { useUndo } from "../lib/undo";
import { useOnline } from "../lib/useOnline";
import { useWide } from "../lib/useWide";
import { DateField } from "../ui/DateField";
import { DemoBanner } from "../ui/Demo";
import { symbolOf } from "../ui/entry";
import { Icon } from "../ui/Icon";
import { Notice } from "../ui/Notice";
import { PanelFrame } from "../ui/PanelFrame";
import { Shell } from "../ui/Shell";
import { Empty, LoadFailed, LoadingRows } from "../ui/States";
import { TransactionPanel } from "../ui/TransactionPanel";

const EVERY: Record<Frequency, string> = { daily: "Every day", weekly: "Every week", monthly: "Every month", yearly: "Every year" };
const weekday = (d: LocalDate) => longDate(d).split(",")[0].split(" ")[0];
/** "Every month on the 19th" */
const how = (every: Frequency, d: LocalDate) => `${EVERY[every]}${every === "daily" ? "" : every === "weekly" ? ` on ${weekday(d)}` : every === "monthly" ? ` on the ${nth(Number(d.slice(8)))}` : ` on ${shortDate(d)}`}`;
const small = (s: string) => s[0].toLowerCase() + s.slice(1);
/** A change that isn't saved yet. `date` only when it was picked. */
interface Draft { amount: string; frequency: Frequency; date: LocalDate | null }
const every = (r: Repeat) => (r.frequency === "none" ? "monthly" : r.frequency);
/** From tomorrow on, so nothing that was missed is added after all. */
const after = (r: Pick<Repeat, "anchorDate">, frequency: Frequency, today: LocalDate) => nextOccurrence({ frequency, anchorDate: r.anchorDate }, today);

export function Repeats() {
  const wide = useWide();
  const online = useOnline();
  const budget = useBudget();
  const b = budget.data;
  const repeats = useRepeats();
  const categories = useCategories();
  const change = useChangeRepeat();
  const undo = useUndo();
  const navigate = useNavigate();
  const asked = (useLocation().state as { repeat?: string } | null)?.repeat;
  const [open, setOpen] = useState<{ id: string; stopping: boolean } | null>(asked ? { id: asked, stopping: false } : null);
  const [drafts, setDrafts] = useKept<Record<string, Draft>>("repeats", NONE, any);
  const drop = (id: string) => setDrafts((d) => { const next = { ...d }; delete next[id]; return next; });
  const section = useRef<HTMLElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  const money = (m: number) => formatMoney(m, b!.currency);
  const list = [...(repeats.data ?? [])].sort((x, y) => Number(y.active) - Number(x.active) || (x.nextDate < y.nextDate ? -1 : x.nextDate > y.nextDate ? 1 : x.title.localeCompare(y.title)));
  const active = list.filter((r) => r.active);
  const totals = (["monthly", "yearly", "weekly", "daily"] as const).flatMap((f) => (["income", "expense"] as const).flatMap((type) => {
    const sum = active.filter((r) => every(r) === f && r.type === type).reduce((s, r) => s + r.amount, 0);
    return sum ? [{ f, type, sum }] : [];
  }));
  const editing = list.find((r) => r.id === open?.id);
  /** Back to the button that was used, or to the list when its row is gone. */
  const focus = (selector: string) => requestAnimationFrame(() => (document.querySelector<HTMLElement>(selector) ?? section.current)?.focus());
  const shut = () => { const id = open?.id; setOpen(null); focus(`[data-repeat="${id}"]`); };

  const act = async (r: Repeat, to: RepeatChange | null, title: string, detail: string) => {
    setError(null);
    try {
      await change.mutateAsync({ repeat: r, change: to, today: b!.today });
      setOpen(null);
      if (to === null || to.amount !== undefined) drop(r.id);
      focus(to?.active === undefined ? `[data-repeat="${r.id}"]` : `[data-pause="${r.id}"]`);
      undo.offer({ title, detail, run: async () => { await change.mutateAsync({ repeat: r, change: {}, today: b!.today }); } });
    } catch (e) { setError(`${to === null ? "It still repeats" : "Nothing changed"}. ${errorText(e, "Try again.")}`); }
  };
  const pause = (r: Repeat) => r.active ? act(r, { active: false }, `Paused “${r.title}”`, "Nothing is added until you resume it")
    : act(r, { active: true, nextDate: after(r, every(r), b!.today) }, `“${r.title}” repeats again`, `Next on ${nearDate(after(r, every(r), b!.today), b!.today)}`);
  const ready = b && repeats.data;
  const problem = (!repeats.data && repeats.error) || (!b && budget.error);

  return (
    <Shell kicker={wide ? "Money · Transactions" : undefined} title={wide ? "Repeats" : "Money"} back={wide ? { to: "/transactions", label: "Back to Transactions" } : undefined} onAdd={() => setAdding(true)}>
      <DemoBanner />
      {!ready ? (problem || !online ? <LoadFailed what="what repeats" error={problem} onRetry={() => { void repeats.refetch(); void budget.refetch(); }} /> : <LoadingRows what="what repeats" />)
        : list.length === 0 ? (
          <Empty title="Nothing repeats yet" action={<button type="button" className="btn" onClick={() => (wide ? navigate("/transactions", { state: { add: "expense" } }) : setAdding(true))}>Add an expense</button>}>When you add something, choose Repeat to have it added for you every month or year.</Empty>
        ) : (
          <div className={`grid grid-cols-1 items-start gap-5 ${editing && wide ? "lg:grid-cols-[minmax(0,1fr)_400px]" : "max-w-[900px]"}`}>
            <section ref={section} tabIndex={-1} aria-label="Repeats" className="glass min-w-0 outline-none px-5 pb-3 pt-4">
              {!wide && <h2 className="pb-1 font-semibold">Repeats</h2>}
              <p className="pb-3 text-caption text-text2">{totals.map((t, i) => <span key={t.f + t.type}>{i > 0 && " · "}<span className="amt">{money(t.sum)}</span> {t.type === "income" ? "in" : "out"} {t.f}</span>)}{totals.length > 0 && " · "}{active.length} active{list.length > active.length && `, ${list.length - active.length} paused`}</p>
              <ul>
                {list.map((r) => (
                  <li key={r.id} className={`flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-border py-2.5 ${open?.id === r.id ? "-mx-3 rounded-2xl border-transparent! bg-(--pill) px-3" : ""}`}>
                    <span className="bead size-7" style={{ "--c": categoryColor(categories.data?.find((c) => c.id === r.categoryId)?.color ?? null) } as CSSProperties} aria-hidden="true" />
                    <span className="flex min-w-0 flex-1 basis-[150px] flex-col">
                      <span className="wrap-anywhere text-small font-semibold">{r.title}</span>
                      <span className="text-caption text-text2">{how(every(r), r.anchorDate)}{r.active && ` · next ${nearDate(r.nextDate, b.today)}`}{drafts[r.id] && <span className="text-warning"> · not saved</span>}</span>
                    </span>
                    {!r.active && <span className="tag" style={{ "--tone": "var(--color-warning)" } as CSSProperties}>Paused</span>}
                    <span className={`num amt ml-auto text-small font-semibold ${r.type === "income" ? "text-success" : ""}`}>{r.type === "income" ? "+" : ""}{money(r.amount)}</span>
                    <span className="flex max-sm:basis-full max-sm:justify-end">
                      <button type="button" data-repeat={r.id} className="btn btn-text" aria-label={`Change ${r.title}`} onClick={() => { setError(null); setOpen({ id: r.id, stopping: false }); }}>Change</button>
                      <button type="button" data-pause={r.id} className="btn btn-text" aria-label={`${r.active ? "Pause" : "Resume"} ${r.title}`} disabled={change.isPending} onClick={() => void pause(r)}>{r.active ? "Pause" : "Resume"}</button>
                      <button type="button" className="btn btn-text text-danger!" aria-label={`Stop ${r.title}`} onClick={() => { setError(null); setOpen({ id: r.id, stopping: true }); }}>Stop</button>
                    </span>
                  </li>
                ))}
              </ul>
              <p className="border-t border-border pt-3 text-caption text-text2">These add themselves to Transactions on their day. Rent and bills in <Link className="link text-caption!" to="/settings/costs">your budget</Link> are only held back, so they aren't here unless you made them repeat.</p>
            </section>
            {editing && open && <ChangeForm key={`${editing.id}-${open.stopping}`} r={editing} stopping={open.stopping} today={b.today} currency={b.currency} inline={wide} busy={change.isPending} error={error} draft={drafts[editing.id]} onDraft={(d) => (d ? setDrafts((all) => ({ ...all, [editing.id]: d })) : drop(editing.id))} onClose={() => { setError(null); shut(); }} onSave={(c, said) => void act(editing, c, said.title, said.detail)} />}
          </div>
        )}
      {adding && b && <TransactionPanel currency={b.currency} timeZone={b.timezone} onClose={() => setAdding(false)} />}
      {error && !editing && <Notice wrong raised={undo.open} onClose={() => setError(null)}>{error}</Notice>}
    </Shell>
  );
}

function ChangeForm({ r, draft, onDraft, stopping, today, currency, inline, busy, error, onClose, onSave }: { r: Repeat; draft: Draft | undefined; onDraft: (d: Draft | undefined) => void; stopping: boolean; today: LocalDate; currency: Parameters<typeof formatMoney>[1]; inline: boolean; busy: boolean; error: string | null; onClose: () => void; onSave: (c: RepeatChange | null, said: { title: string; detail: string }) => void }) {
  const start: Draft = { amount: fromMinor(r.amount).toFixed(2), frequency: every(r), date: null };
  const { amount, frequency, date: picked } = draft ?? start;
  const set = (c: Partial<Draft>) => { const d = { ...(draft ?? start), ...c }; onDraft(d.amount === start.amount && d.frequency === start.frequency && d.date === null ? undefined : d); };
  const moved = picked !== null, date = picked ?? (r.active && r.nextDate > today ? r.nextDate : after(r, every(r), today));
  const [half, setHalf] = useState(false); // the date is only partly typed
  const [tried, setTried] = useState(false);
  const minor = parseAmount(amount);
  const wrong = minor === null ? amountAdvice(amount) : !date || date <= today ? "Pick a day after today for the next one." : null;
  const money = (m: number) => formatMoney(m, currency);
  const changed = minor !== r.amount || frequency !== r.frequency || moved;
  // A day that wasn't touched keeps its start, so one on the 31st stays on the 31st after a short month.
  const anchor = moved ? date : r.anchorDate;
  const next = moved ? date : after({ anchorDate: anchor }, frequency, today);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (stopping) return onSave(null, { title: `“${r.title}” stopped repeating`, detail: "What it already added stays" });
    setTried(true);
    if (wrong || half || busy) return;
    onSave({ amount: minor!, frequency, anchorDate: anchor, nextDate: next }, { title: `Changed “${r.title}”`, detail: r.active ? `Next on ${nearDate(next, today)}` : "Still paused" });
  };
  return (
    <PanelFrame inline={inline} label={stopping ? `Stop ${r.title}` : `Change ${r.title}`} onClose={onClose}>
      <form onSubmit={submit} noValidate className="flex flex-col gap-3.5" onKeyDown={(e) => { if (e.key === "Escape" && inline) onClose(); }}>
        <div className="flex min-h-8 items-center gap-2"><h2 className="wrap-anywhere mr-auto font-semibold">{stopping ? `Stop repeating ${r.title}?` : `Change ${r.title}`}</h2><button type="button" className="round -my-1.5 -mr-2" aria-label="Close" onClick={onClose}><Icon name="close" /></button></div>
        {stopping ? <p className="text-small text-text2">It won't add anything more. What it already added stays in Transactions. To skip it for a while instead, pause it.</p> : (
          <>
            <label className="label">Amount<span className="field flex items-center gap-1"><span aria-hidden="true">{symbolOf(currency)}</span><input autoFocus aria-label="Amount" className="num amt w-full min-w-0 bg-transparent font-medium outline-none" inputMode="decimal" autoComplete="off" value={amount} onChange={(e) => set({ amount: e.target.value })} /></span></label>
            {minor !== null && minor !== r.amount && <p className="amt -mt-2 text-caption text-warning">● Changed · was {money(r.amount)}</p>}
            <label className="label">How often<select className="field" value={frequency} onChange={(e) => set({ frequency: e.target.value as Frequency })}>{Object.entries(EVERY).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
            <DateField label="Next one on" min={addDays(today, 1)} value={next} tried={tried} onChange={(d) => set({ date: d })} onWrong={setHalf} />
            <p className="rounded-2xl border border-border p-3 text-caption text-text2"><b className="block text-small font-semibold text-text">Only future ones change</b>{wrong ? "" : <>From {nearDate(next, today)} it adds <span className="amt">{money(minor!)}</span>, {small(how(frequency, anchor))}. </>}What it already added stays as it is. Your budget doesn't change with it.</p>
            {tried && wrong && <p role="alert" className="text-caption text-danger">{wrong}</p>}
          </>
        )}
        {error && <p role="alert" className="text-caption text-danger">{error}</p>}
        <div className="flex gap-2">
          <button type="button" className="btn btn-outline" onClick={() => { if (!stopping) onDraft(undefined); onClose(); }}>{stopping ? "Keep it" : "Cancel"}</button>
          <button type="submit" autoFocus={stopping} className={`btn flex-1 ${stopping ? "btn-danger" : ""}`} disabled={busy || (!stopping && !changed)}>{busy ? "Saving…" : stopping ? "Stop repeating" : "Save change"}</button>
        </div>
      </form>
    </PanelFrame>
  );
}
