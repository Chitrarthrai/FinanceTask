import { useEffect, useState } from "react";
import { useBudget, useCategories, useDeleteTransaction, useRestoreTransaction, useTransactions, type Category, type Transaction } from "@financetask/api";
import { clock, dayTitle, errorText, formatMoney, fromMinor, groupByDay, monthTitle, paymentLabel, shiftMonth, signedMoney, type CurrencyCode } from "@financetask/core";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { categoryColor } from "../lib/format";
import { useWide } from "../lib/useWide";
import type { Draft } from "../ui/CommandBar";
import { Icon } from "../ui/Icon";
import { Shell } from "../ui/Shell";
import { TransactionPanel } from "../ui/TransactionPanel";
import { TransactionRow } from "../ui/TransactionRow";

const UNDO_MS = 10_000;
const SOURCES = [["manual", "Manual"], ["recurring", "Recurring"], ["ai", "AI"], ["shared_sms", "Shared SMS"]] as const;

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
  const [draft, setDraft] = useState<Draft>();
  const [saved, setSaved] = useState<{ at: string; count: number }>();
  const wide = useWide();
  const [undo, setUndo] = useState<Transaction | null>(null);

  useEffect(() => {
    if (!undo) return;
    const timer = setTimeout(() => setUndo(null), UNDO_MS);
    return () => clearTimeout(timer);
  }, [undo]);

  // The command bar arrives with a draft expense, or a transaction to open.
  const { state, pathname, search: query } = useLocation();
  const navigate = useNavigate();
  const asks = state as { draft?: Draft; openId?: string; add?: boolean } | null;
  const found = asks?.openId ? list.data?.find((t) => t.id === asks.openId) : undefined;
  useEffect(() => {
    if (!asks?.draft && !asks?.add && !found) return;
    setDraft(asks?.draft);
    setSaved(undefined);
    setPanel(found ?? "new");
    navigate(pathname + query, { replace: true, state: null });
  }, [asks, found, navigate, pathname, query]);

  const open = (p: Transaction | "new" | null) => {
    setPanel(p);
    setDraft(undefined);
    setSaved(undefined);
  };
  // The list has the latest copy of the open row, for example with a receipt just added.
  const editing = panel === "new" || !panel ? undefined : (list.data?.find((t) => t.id === panel.id) ?? panel);
  const byId = new Map(categories.data?.map((c) => [c.id, c]));
  const q = search.trim().toLowerCase();
  const shown = (list.data ?? []).filter(
    (t) =>
      t.reviewStatus !== "rejected" &&
      (type === "all" || t.type === type) &&
      (!category || (category === "none" ? t.categoryId === null : t.categoryId === category)) &&
      (!source || t.source === source) &&
      (!q || [t.title, t.notes, paymentLabel(t.paymentMethod), String(fromMinor(t.amount))].some((s) => s?.toLowerCase().includes(q))),
  );
  const filtered = Boolean(q || category || source || type !== "all");
  const clear = () => { setSearch(""); setType("all"); setCategory(""); setSource(""); };
  const go = (n: number) => setParams({ month: shiftMonth(month, n) });

  const onDelete = async (t: Transaction) => {
    open(null);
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
    <Shell kicker={`Money · ${monthTitle(month)}`} title="Transactions" onAdd={() => open("new")}>
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_340px] xl:grid-cols-[minmax(0,1fr)_420px]">
      <section className="flex min-w-0 flex-col gap-3 sheet-lg" aria-label="Transactions">
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative w-full lg:w-[280px]">
          <span className="sr-only">Search transactions</span>
          <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted"><Icon name="search" /></span>
          <input type="search" className="field pl-11 lg:min-h-11!" placeholder="Search transactions" value={search} onChange={(e) => setSearch(e.target.value)} />
        </label>
        {(["all", "expense", "income"] as const).map((t) => (
          <button key={t} type="button" className="chip" aria-pressed={type === t} onClick={() => setType(t)}>{t === "all" ? "All" : t === "expense" ? "Expense" : "Income"}</button>
        ))}
        <select aria-label="Category" className="chip" data-on={category !== ""} value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">Category</option>
          {categories.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          <option value="none">No category</option>
        </select>
        {SOURCES.map(([v, l]) => <button key={v} type="button" className="chip" aria-pressed={source === v} onClick={() => setSource(source === v ? "" : v)}>{l}</button>)}
        <div className="ml-auto flex items-center max-sm:w-full max-sm:justify-between">
          <button type="button" className="round" aria-label="Previous month" onClick={() => go(-1)}><Icon name="back" /></button>
          <span className="text-center text-[13px] font-semibold" aria-live="polite">{monthTitle(month)}</span>
          <button type="button" className="round disabled:opacity-40" aria-label="Next month" disabled={!thisMonth || month >= thisMonth} onClick={() => go(1)}><Icon name="next" /></button>
        </div>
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
          {filtered ? <button type="button" className="btn btn-outline" onClick={clear}>Clear filters</button> : <button type="button" className="btn" onClick={() => open("new")}>Add an expense</button>}
        </div>
      ) : wide ? (
        <Table days={groupByDay(shown)} byId={byId} currency={b.currency} today={b.today} selected={panel === "new" ? undefined : panel?.id} onOpen={open} />
      ) : (
        <div className="grid grid-cols-1 items-start gap-4">
          {groupByDay(shown).map((d) => (
            <section key={d.date} className="glass px-5 pb-1.5 pt-3" aria-label={dayTitle(d.date, b.today)}>
              <div className="flex min-h-9 items-center justify-between">
                <h2 className="text-small font-semibold">{dayTitle(d.date, b.today)}</h2>
                <span className="num amt text-[13px] text-text2">{d.total > 0 ? "+" : d.total < 0 ? "−" : ""}{formatMoney(Math.abs(d.total), b.currency)}</span>
              </div>
              {d.items.map((t) => (
                <TransactionRow key={t.id} t={t} category={byId.get(t.categoryId ?? "")} currency={b.currency} timeZone={b.timezone} onOpen={() => open(t)} />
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
      {!wide && panel && b && <TransactionPanel key={panel === "new" ? "new" : panel.id} editing={editing} draft={draft} currency={b.currency} timeZone={b.timezone} onClose={() => open(null)} onDelete={(t) => void onDelete(t)} />}
      </section>
      {wide && b && (
        <TransactionPanel
          inline key={panel && panel !== "new" ? panel.id : `new-${draft?.title ?? ""}-${draft?.amount ?? ""}-${saved?.count ?? 0}`}
          editing={editing} draft={draft} savedAt={saved?.at} currency={b.currency} timeZone={b.timezone}
          onClose={() => open(null)} onDelete={(t) => void onDelete(t)}
          onSaved={() => { setDraft(undefined); setSaved((s) => ({ at: clock(new Date().toISOString(), b.timezone), count: (s?.count ?? 0) + 1 })); }}
        />
      )}
      </div>
    </Shell>
  );
}

const TONE = { manual: "var(--color-text2)", recurring: "var(--color-success)", ai: "var(--info)", shared_sms: "var(--color-primary)" };
const TAG = { manual: "Manual", recurring: "Recurring", ai: "AI", shared_sms: "SMS" };

function Table({ days, byId, currency, today, selected, onOpen }: {
  days: ReturnType<typeof groupByDay<Transaction>>;
  byId: Map<string, Category>;
  currency: CurrencyCode;
  today: string;
  selected?: string;
  onOpen: (t: Transaction) => void;
}) {
  return (
    <table className="w-full border-collapse text-small">
      <thead>
        <tr className="text-left text-caption text-text2">
          {["Title", "Category", "Source", "Paid with"].map((h) => <th key={h} scope="col" className={`py-2 font-medium ${h === "Paid with" ? "hidden xl:table-cell" : ""}`}>{h}</th>)}
          <th scope="col" className="text-right font-medium">Amount</th>
        </tr>
      </thead>
      {days.map((d) => (
        <tbody key={d.date}>
          <tr>
            <th colSpan={3} scope="rowgroup" className="pb-1.5 pt-3.5 text-left text-[13px] font-semibold">{dayTitle(d.date, today)}</th>
            <td className="hidden xl:table-cell" />
            <td className="num amt pt-2 text-right text-caption text-text2">{d.total > 0 ? "+" : d.total < 0 ? "−" : ""}{formatMoney(Math.abs(d.total), currency)}</td>
          </tr>
          {d.items.map((t) => {
            const c = byId.get(t.categoryId ?? "");
            const saving = t.id.startsWith("temp-");
            return (
              <tr key={t.id} aria-selected={t.id === selected} onClick={() => !saving && onOpen(t)} className={`h-[52px] cursor-pointer border-t border-border ${t.id === selected ? "bg-(--pill)" : "hover:bg-(--pill)/50"}`}>
                <td className="max-w-0 w-[36%] pr-3">
                  <button type="button" disabled={saving} className="flex w-full min-w-0 cursor-pointer items-center gap-2.5 text-left">
                    <span className="bead size-[26px]" style={{ "--c": categoryColor(c?.color ?? null) } as React.CSSProperties} aria-hidden="true" />
                    <span className="truncate">{t.title}</span>
                  </button>
                </td>
                <td className="text-text2">{c?.name ?? "No category"}</td>
                <td>
                  <span className="tag" style={{ "--tone": TONE[t.source] } as React.CSSProperties}>{saving ? "Saving…" : TAG[t.source]}</span>
                  {t.reviewStatus === "pending" && <span className="tag ml-1" style={{ "--tone": "var(--color-warning)" } as React.CSSProperties}>To review</span>}
                </td>
                <td className="hidden text-text2 xl:table-cell">{paymentLabel(t.paymentMethod) ?? "—"}</td>
                <td className={`num amt text-right font-semibold ${t.type === "income" ? "text-success" : ""}`}>{signedMoney(t, currency)}</td>
              </tr>
            );
          })}
        </tbody>
      ))}
    </table>
  );
}
