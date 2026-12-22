import { useEffect, useState } from "react";
import { useBudget, useCategories, useDeleteTransaction, useRestoreTransaction, useTransactions, type Transaction } from "@financetask/api";
import { formatMoney, fromMinor } from "@financetask/core";
import { useSearchParams } from "react-router-dom";
import { dayTitle, errorText, monthTitle, shiftMonth } from "../lib/format";
import { Icon } from "../ui/Icon";
import { Shell } from "../ui/Shell";
import { TransactionPanel } from "../ui/TransactionPanel";
import { TransactionRow } from "../ui/TransactionRow";

const UNDO_MS = 10_000;
const SOURCES = [["manual", "Manual"], ["recurring", "Recurring"], ["ai", "AI"], ["shared_sms", "Shared SMS"]] as const;

/** Newest day first. The total counts approved rows only, as the budget does. */
export function groupByDay(list: Transaction[]): { date: string; items: Transaction[]; total: number }[] {
  const days = new Map<string, Transaction[]>();
  for (const t of list) days.set(t.localDate, [...(days.get(t.localDate) ?? []), t]);
  return [...days]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([date, items]) => ({
      date,
      items,
      total: items.reduce((s, t) => s + (t.reviewStatus === "approved" ? (t.type === "income" ? t.amount : -t.amount) : 0), 0),
    }));
}

export function Transactions() {
  const budget = useBudget();
  const [params, setParams] = useSearchParams();
  const asked = params.get("month");
  const thisMonth = budget.data?.today.slice(0, 7);
  const month = asked && /^\d{4}-(0[1-9]|1[0-2])$/.test(asked) ? asked : (thisMonth ?? new Date().toISOString().slice(0, 7));
  const list = useTransactions(month);
  const categories = useCategories();
  const remove = useDeleteTransaction();
  const restore = useRestoreTransaction();

  const [search, setSearch] = useState("");
  const [type, setType] = useState<"all" | Transaction["type"]>("all");
  const [category, setCategory] = useState("");
  const [source, setSource] = useState("");
  const [panel, setPanel] = useState<Transaction | "new" | null>(null);
  const [undo, setUndo] = useState<Transaction | null>(null);

  useEffect(() => {
    if (!undo) return;
    const timer = setTimeout(() => setUndo(null), UNDO_MS);
    return () => clearTimeout(timer);
  }, [undo]);

  const byId = new Map(categories.data?.map((c) => [c.id, c]));
  const q = search.trim().toLowerCase();
  const shown = (list.data ?? []).filter(
    (t) =>
      t.reviewStatus !== "rejected" &&
      (type === "all" || t.type === type) &&
      (!category || (category === "none" ? t.categoryId === null : t.categoryId === category)) &&
      (!source || t.source === source) &&
      (!q || [t.title, t.notes, t.paymentMethod, String(fromMinor(t.amount))].some((s) => s?.toLowerCase().includes(q))),
  );
  const filtered = Boolean(q || category || source || type !== "all");
  const clear = () => { setSearch(""); setType("all"); setCategory(""); setSource(""); };
  const go = (n: number) => setParams({ month: shiftMonth(month, n) });

  const onDelete = async (t: Transaction) => {
    setPanel(null);
    restore.reset();
    try {
      await remove.mutateAsync({ id: t.id, month: t.localDate.slice(0, 7) });
      setUndo(t);
    } catch {
      // the row comes back and the error shows below
    }
  };
  const onUndo = async () => {
    if (!undo) return;
    try {
      await restore.mutateAsync(undo.id);
      setUndo(null);
    } catch {
      // keep the toast so Undo can be tried again
    }
  };

  const b = budget.data;
  const loadError = budget.error ?? list.error;
  return (
    <Shell
      kicker={b && `${formatMoney(Math.max(0, b.remainingToday), b.currency)} left today`}
      title="Transactions"
      onAdd={() => setPanel("new")}
      actions={
        <div className="glass order-last flex w-full items-center justify-between sm:order-none sm:w-auto" style={{ borderRadius: 999 }}>
          <button type="button" className="round" aria-label="Previous month" onClick={() => go(-1)}><Icon name="back" /></button>
          <span className="min-w-36 text-center text-small font-semibold" aria-live="polite">{monthTitle(month)}</span>
          <button type="button" className="round disabled:opacity-40" aria-label="Next month" disabled={!thisMonth || month >= thisMonth} onClick={() => go(1)}><Icon name="next" /></button>
        </div>
      }
    >
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative w-full lg:w-80">
          <span className="sr-only">Search transactions</span>
          <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted"><Icon name="search" /></span>
          <input type="search" className="field pl-11" placeholder="Search title, note, amount" value={search} onChange={(e) => setSearch(e.target.value)} />
        </label>
        {(["all", "expense", "income"] as const).map((t) => (
          <button key={t} type="button" className="chip" aria-pressed={type === t} onClick={() => setType(t)}>{t === "all" ? "All" : t === "expense" ? "Expense" : "Income"}</button>
        ))}
        <select aria-label="Category" className="chip" aria-pressed={undefined} value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">Any category</option>
          {categories.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          <option value="none">No category</option>
        </select>
        <select aria-label="Source" className="chip" value={source} onChange={(e) => setSource(e.target.value)}>
          <option value="">Any source</option>
          {SOURCES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      </div>

      {remove.isError && <p role="alert" className="glass p-4 text-small text-danger">Couldn't delete it. {errorText(remove.error, "")}</p>}
      {loadError ? (
        <div role="alert" className="glass flex flex-col items-start gap-3 p-6">
          <p className="font-semibold">Couldn't load your transactions</p>
          <p className="text-small text-text2">{loadError.message}</p>
          <button type="button" className="btn btn-outline" onClick={() => { void budget.refetch(); void list.refetch(); }}>Try again</button>
        </div>
      ) : !list.data || !b ? (
        <p role="status" className="glass p-6 text-text2">Loading transactions…</p>
      ) : shown.length === 0 ? (
        <div className="glass flex flex-col items-center gap-3 p-10 text-center">
          <p className="font-semibold">{filtered ? "Nothing matches" : `Nothing in ${monthTitle(month)} yet`}</p>
          {filtered ? <button type="button" className="btn btn-outline" onClick={clear}>Clear filters</button> : <button type="button" className="btn" onClick={() => setPanel("new")}>Add an expense</button>}
        </div>
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-2">
          {groupByDay(shown).map((d) => (
            <section key={d.date} className="glass px-5 pb-1.5 pt-3" aria-label={dayTitle(d.date, b.today)}>
              <div className="flex min-h-9 items-center justify-between">
                <h2 className="text-small font-semibold">{dayTitle(d.date, b.today)}</h2>
                <span className="num amt text-[13px] text-text2">{d.total > 0 ? "+" : d.total < 0 ? "−" : ""}{formatMoney(Math.abs(d.total), b.currency)}</span>
              </div>
              {d.items.map((t) => (
                <TransactionRow key={t.id} t={t} category={byId.get(t.categoryId ?? "")} currency={b.currency} timeZone={b.timezone} onOpen={() => setPanel(t)} />
              ))}
            </section>
          ))}
        </div>
      )}

      {undo && (
        <div role="status" className="glass-overlay fixed inset-x-4 bottom-24 z-20 mx-auto flex max-w-md items-center justify-between gap-3 py-2 pl-5 pr-2 lg:bottom-6">
          <span className="min-w-0 truncate text-small">{restore.isError ? "Couldn't restore it" : `Deleted “${undo.title}”`}</span>
          <button type="button" className="btn btn-text" disabled={restore.isPending} onClick={() => void onUndo()}>{restore.isError ? "Try again" : "Undo"}</button>
        </div>
      )}
      {panel && b && (
        <TransactionPanel key={panel === "new" ? "new" : panel.id} editing={panel === "new" ? undefined : panel} currency={b.currency} timeZone={b.timezone} onClose={() => setPanel(null)} onDelete={(t) => void onDelete(t)} />
      )}
    </Shell>
  );
}
