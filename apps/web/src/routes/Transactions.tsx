import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { kindOn, toSpendEntry, useBudget, useCategories, useDeleteTransaction, useRepeats, useRestoreTransaction, useSearchTransactions, useTransactions, SEARCH_LIMIT, type BudgetData, type Transaction, type TransactionSearch } from "@financetask/api";
import { budgetOn, clock, closestWord, dayTitle, daysUnderBudget, errorText, formatMoney, fromMinor, groupByDay, leftToday, monthName, monthRange, monthTitle, paymentLabel, settingsOn, shiftMonth, shortDate, withoutSpend, type CurrencyCode } from "@financetask/core";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { download, toCsv } from "../lib/csv";
import { quoted } from "../lib/format";
import { isCopy, loadedAt } from "../lib/lastCopy";
import { useRowDrafts } from "../lib/rowDrafts";
import { useUndo } from "../lib/undo";
import { useKeys } from "../lib/useKeys";
import { useOnline } from "../lib/useOnline";
import { useRoomy, useWide } from "../lib/useWide";
import { AddLine, type Start } from "../ui/AddLine";
import type { Draft, EntryType } from "../ui/entry";
import { DemoBanner, OffInDemo, useDemo } from "../ui/Demo";
import { Icon } from "../ui/Icon";
import { monthIn, MonthNav } from "../ui/MonthNav";
import { Notice } from "../ui/Notice";
import { stuck, toFirstRow } from "../lib/side";
import { PickSelect } from "../ui/Pick";
import { ReceiptViewer } from "../ui/Receipt";
import { RepeatFailed, type FailedRepeat } from "../ui/RepeatFailed";
import { Shell } from "../ui/Shell";
import { Empty, LoadFailed, LoadingRows, Stale } from "../ui/States";
import { TransactionPanel, type EditValues } from "../ui/TransactionPanel";
import { TransactionRow } from "../ui/TransactionRow";

const SOURCES: Record<Transaction["source"], string> = { manual: "Added by hand", recurring: "Repeats", ai: "AI", shared_sms: "Shared SMS" };
const EVERY = { none: undefined, daily: "Daily", weekly: "Weekly", monthly: "Monthly", yearly: "Yearly" } as const;
const TYPES = [["all", "All"], ["expense", "Expenses"], ["income", "Income"]] as const;

interface Filters { /** Show the matches of every month. */ everywhere?: boolean; search: string; type: "all" | EntryType; category: string; source: string }
/** The button that was pressed is about to go, so the keyboard carries on from the search. */
const focusSearch = () => document.getElementById("search")?.focus();

export function Transactions() {
  const budget = useBudget();
  const [params, setParams] = useSearchParams();
  const asked = params.get("month");
  const b = budget.data;
  const thisMonth = b?.today.slice(0, 7) ?? new Date().toISOString().slice(0, 7);
  const month = monthIn(asked, thisMonth);
  const past = month < thisMonth;
  const lastDay = monthRange(month).end;
  const closed = useBudget(past ? lastDay : undefined);
  const list = useTransactions(month);
  const before = useTransactions(shiftMonth(month, -1));
  const categories = useCategories();
  const repeats = useRepeats();
  const demo = useDemo();
  const remove = useDeleteTransaction();
  const restore = useRestoreTransaction();
  const wide = useWide();
  // A tablet has the add line and the summary too; only editing opens as a sheet there.
  const roomy = useRoomy();
  const online = useOnline();

  const [search, setSearch] = useState("");
  const [type, setType] = useState<"all" | EntryType>("all");
  const [category, setCategory] = useState(() => params.get("category") ?? "");
  const [source, setSource] = useState("");
  const [everywhere, setEverywhere] = useState<string | null>(null); // the search that is shown for all months
  const [panel, setPanel] = useState<Transaction | null>(null);
  const [adding, setAdding] = useState<{ draft?: Draft } | null>(null); // the phone sheet
  const [start, setStart] = useState<Start | null>(null); // the desktop add line
  const [drafts, setDrafts] = useRowDrafts();
  const [fresh, setFresh] = useState<string>();
  const [failed, setFailed] = useState<FailedRepeat | null>(null);
  const undo = useUndo();
  const [viewing, setViewing] = useState<string | null>(null);
  const [landed, setLanded] = useState<Transaction | null>(null); // the last one saved, in case this list doesn't show it
  const onStarted = useCallback(() => setStart(null), []);

  // The rail, the N and I keys and the command bar arrive with something to add, or a transaction to open.
  const { state, pathname, search: query } = useLocation();
  const navigate = useNavigate();
  const asks = state as { draft?: Draft; openId?: string; add?: EntryType; restore?: Filters } | null;
  const found = asks?.openId ? list.data?.find((t) => t.id === asks.openId) : undefined;
  useEffect(() => {
    if (!asks?.draft && !asks?.add && !found) return;
    if (found) setPanel(found);
    else if (roomy) setStart({ type: asks?.add ?? "expense", draft: asks?.draft });
    else setAdding({ draft: asks?.draft });
    navigate(pathname + query, { replace: true, state: null });
  }, [asks, found, navigate, pathname, query, roomy]);

  // Back from a result found in all months: the search as it was.
  const restore_ = asks?.restore;
  useEffect(() => {
    if (!restore_) return;
    setSearch(restore_.search); setType(restore_.type); setCategory(restore_.category); setSource(restore_.source); setEverywhere(restore_.everywhere ? restore_.search : null);
  }, [restore_]);
  // A row belongs to the month it was opened in: Back and Forward close it.
  const [inMonth, setInMonth] = useState(month);
  if (inMonth !== month) {
    setInMonth(month);
    if (panel && panel.localDate.slice(0, 7) !== month) setPanel(null);
  }
  const [seek, setSeek] = useState<string>();
  useEffect(() => {
    const row = seek && list.data?.some((t) => t.id === seek) && document.querySelector<HTMLElement>(`[data-tx="${seek}"]`);
    if (!row) return;
    row.scrollIntoView?.({ block: "center" });
    setSeek(undefined);
  }, [seek, list.data, month]);

  const go = (to: string) => { setLanded(null); open(null); setParams(to === thisMonth ? {} : { month: to }); };
  const open = (t: Transaction | null) => {
    // One that waits is decided in Review: editing it here would leave it waiting.
    if (t?.reviewStatus === "pending") return void navigate(`/review?id=${t.id}`);
    setPanel(t); 
    setFailed(null);
    if (remove.isError) remove.reset();
  };
  /** After a panel closes the keyboard carries on from its row. */
  const focusRow = (id?: string) => requestAnimationFrame(() => (document.querySelector<HTMLElement>(`[data-tx="${id}"]`) ?? document.getElementById("transactions"))?.focus({ preventScroll: true }));
  const close = () => { focusRow(panel?.id); open(null); };
  const keep = (id: string, v: EditValues | null) => setDrafts((d) => {
    const next = { ...d };
    if (v) next[id] = v;
    else delete next[id];
    return next;
  });
  // The list has the latest copy of the open row, for example with a receipt just added.
  const editing = panel ? (list.data?.find((t) => t.id === panel.id) ?? panel) : undefined;
  // Each category in the group it was in then, so the "Not pocket money" tags always add up with "Spent".
  const asOf = past ? lastDay : b?.today;
  const byId = useMemo(() => new Map(categories.data?.map((c) => [c.id, asOf ? { ...c, kind: kindOn(c, asOf) } : c])), [categories.data, asOf]);
  const every = useMemo(() => new Map(repeats.data?.filter((r) => r.active).map((r) => [r.id, EVERY[r.frequency]])), [repeats.data]);
  const history = useMemo(() => [...(list.data ?? []), ...(before.data ?? [])], [list.data, before.data]);
  const spent = useMemo(() => {
    const out = new Map<string | null, number>();
    for (const t of list.data ?? []) if (t.type === "expense" && t.reviewStatus === "approved") out.set(t.categoryId, (out.get(t.categoryId) ?? 0) + t.amount);
    return out;
  }, [list.data]);

  const all = (list.data ?? []).filter((t) => t.reviewStatus !== "rejected");
  const q = search.trim().toLowerCase();
  const matches = (t: Transaction) =>
    (type === "all" || t.type === type) &&
    (!category || (category === "none" ? t.categoryId === null : t.categoryId === category)) &&
    (!source || t.source === source) &&
    (!q || [t.title, t.notes, String(fromMinor(t.amount)), fromMinor(t.amount).toFixed(2)].some((s) => s?.toLowerCase().includes(q.replace(/^₹|(?<=\d),(?=\d)/g, ""))));
  const shown = all.filter(matches);
  const filtered = Boolean(q || category || source || type !== "all");
  const clear = () => { setSearch(""); setType("all"); setCategory(""); setSource(""); };
  // Only worth saying when it can't be seen right now; filters chosen later are the user's own doing.
  const land = (t: Transaction) => setLanded(t.localDate.slice(0, 7) !== month || !matches(t) ? t : null);
  const saved = (t: Transaction) => { setFresh(t.id); land(t); };
  const elsewhere = landed && (landed.localDate.slice(0, 7) !== month ? "month" : !matches(landed) ? "filter" : null);
  const bills = all.filter((t) => t.reviewStatus === "approved" && t.type === "expense" && ["fixed", "variable"].includes(byId.get(t.categoryId ?? "")?.kind ?? "")).reduce((s, t) => s + t.amount, 0);
  const receipts = all.filter((t) => t.receiptPath);

  const onDelete = async (t: Transaction) => {
    const at = shown.findIndex((s) => s.id === t.id);
    focusRow((shown[at + 1] ?? shown[at - 1])?.id);
    open(null);
    setLanded(null);
    const entry = toSpendEntry(t, new Map(categories.data?.map((c) => [c.id, c])));
    const counts = b && !past && b.health !== "unconfigured" && t.reviewStatus === "approved" && (byId.get(t.categoryId ?? "")?.kind ?? "pocket") === "pocket" && t.type === "expense";
    const after = counts ? budgetOn(b.plan, withoutSpend(b.spends, entry), b.today) : null;
    const left = after && leftToday(after);
    try {
      await remove.mutateAsync({ id: t.id, month: t.localDate.slice(0, 7) });
      keep(t.id, null);
      // Only now: a delete that fails must not use up the Undo of the one before.
      undo.offer({ title: `Deleted “${t.title}”`, amount: b && formatMoney(t.amount, b.currency), run: async () => { await restore.mutateAsync(t.id); back.current(t); }, detail: b && left !== null ? (left < 0 ? `Still ${formatMoney(-left, b.currency)} over today` : `Today's left is now ${formatMoney(left, b.currency)}`) : "Today's money doesn't change" });
    } catch {
      // the row comes back and the error shows below
    }
  };
  // As this page is when Undo is pressed: the filters may have changed since.
  const back = useRef<(t: Transaction) => void>(() => {});
  useEffect(() => { back.current = (t) => { saved(t); focusRow(t.id); }; });
  useKeys({
    "[": () => go(shiftMonth(month, -1)),
    "]": past ? () => go(shiftMonth(month, 1)) : undefined,
    t: past ? () => go(thisMonth) : undefined,
  });

  const exportCsv = () => {
    if (!b) return;
    download(`financetask-${month}${filtered ? "-filtered" : ""}.csv`, toCsv(shown.map((t) => ({
      date: t.localDate, time: clock(t.occurredAt, b.timezone), type: t.type, title: t.title, category: byId.get(t.categoryId ?? "")?.name ?? "", amount: fromMinor(t.amount),
      currency: b.currency, paid_with: paymentLabel(t.paymentMethod) ?? "", source: SOURCES[t.source], notes: t.notes ?? "",
    }))));
  };
  // A failed refresh keeps what is already on screen.
  const loadError = (!b && budget.error) || (!list.data && list.error);
  const cut = !online && (!b || !list.data);
  const reload = () => { void budget.refetch(); void list.refetch(); };
  const m = past ? closed.data : b;
  const pocket = m && m.spentBeforeToday + m.spentToday;
  const categoryName = category === "none" ? "No category" : (byId.get(category)?.name ?? "All");
  const exportButton = demo ? <OffInDemo what="Export" why="It would download the sample data, not yours. With a free account you can export your own months as CSV." className="lg:min-h-12!">Export CSV</OffInDemo> : <button type="button" className="btn btn-outline min-h-11! lg:min-h-12!" disabled={!b || shown.length === 0} onClick={exportCsv}>{wide && <Icon name="download" />}Export CSV</button>;

  // For the matches of all months, which open in the month they belong to.
  const wanted: TransactionSearch = { text: search.trim(), type: type === "all" ? undefined : type, categoryId: !category ? undefined : category === "none" ? null : category, source: (source || undefined) as Transaction["source"] | undefined };
  const monthRow = (t: Transaction) => <TransactionRow key={t.id} t={t} category={byId.get(t.categoryId ?? "")} currency={b!.currency} timeZone={b!.timezone} when={`${shortDate(t.localDate)} ${t.localDate.slice(0, 4)}`} onOpen={() => { navigate(pathname + query, { replace: true, state: { restore: { search, type, category, source, everywhere: everywhere === search } satisfies Filters } }); clear(); go(t.localDate.slice(0, 7)); open(t); setSeek(t.id); }} />;

  const filters = `${search}|${type}|${category}|${source}`, shownFor = useRef(filters);
  useEffect(() => { if (shownFor.current !== filters) { shownFor.current = filters; toFirstRow(); } }, [filters]);

  const addLine = roomy && b && (
    <AddLine
      start={start} onStarted={onStarted} categories={categories.data ?? []} past={history} spent={spent} defaultDate={past ? lastDay : undefined}
      hint={past ? `Adding to ${monthName(month)} because you are viewing ${monthName(month)}` : "Amount first, then what. The category is guessed and shown with a tick."}
      currency={b.currency} timeZone={b.timezone} onAdded={(t) => { saved(t); open(null); }} onRepeatFailed={(f) => { setPanel(null); setFailed(f); }}
    />
  );

  return (
    <Shell kicker={wide ? "Money" : undefined} title={wide ? "Transactions" : "Money"} actions={!wide && exportButton} onAdd={() => (roomy ? setStart({ type: "expense" }) : setAdding({}))} onNew={(t) => setStart({ type: t })}>
      <DemoBanner />
      <div className="flex flex-wrap items-center gap-x-3.5 gap-y-2">
        <MonthNav month={month} thisMonth={thisMonth} onGo={go} />
        {past && <button type="button" className="btn min-h-11! max-lg:w-full" onClick={() => go(thisMonth)}><Icon name="undo" />Back to {monthName(thisMonth)} · now</button>}
        {wide && <span className="flex items-center gap-1.5 text-caption text-text2 max-xl:hidden"><kbd className="kbd h-6!">[</kbd><kbd className="kbd h-6!">]</kbd>change month{past && <><kbd className="kbd h-6!">T</kbd>back to now</>}</span>}
        {!(m && list.data) && !loadError && !cut && <span className="skeleton h-3.5 w-60 max-lg:my-[3px] max-lg:ml-1 lg:ml-auto" aria-hidden="true" />}
        {m && pocket !== undefined && list.data && (
          <span className="num ml-auto text-[13px] text-text2 max-lg:ml-1">{!(past && all.length === 0) && <><span className="amt">Spent {formatMoney(pocket, m.currency)}{m.health === "unconfigured" ? "" : ` of ${formatMoney(m.pool, m.currency)}`}</span> · </>}{all.length} {all.length === 1 ? "transaction" : "transactions"}</span>
        )}
        {wide && exportButton}
      </div>

      {past && b && (
        <p role="note" className="flex items-center gap-3 rounded-[18px] border border-(--past) bg-(--past-bg) px-4 py-3 text-small">
          <span className="text-(--past)"><Icon name="history" /></span>
          <span><b className="font-semibold">You're looking back at {monthTitle(month)}.</b> Anything you add here goes into {monthName(month)} and doesn't change today's money.</span>
        </p>
      )}

      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_340px] xl:grid-cols-[minmax(0,1fr)_440px] lg:grid-rows-[auto_1fr] lg:[&>.panel]:col-start-2 lg:[&>.panel]:row-span-2 lg:[&>.panel]:row-start-1">
        {/* One place in the tree for every width, so turning a tablet keeps what was typed. */}
        {addLine ? <div className="min-w-0">{addLine}</div> : roomy && !b && !loadError && !cut && <span className="skeleton h-[212px] rounded-[26px]! lg:h-[174px]" aria-hidden="true" />}
        <section className="flex min-w-0 flex-col gap-3.5 outline-none max-lg:order-1 lg:col-start-1" aria-label="Transactions" id="transactions" tabIndex={-1}>
          <div ref={stuck} className="filters flex flex-wrap items-center gap-2">
            <label className="field flex min-h-12! min-w-[200px] flex-1 items-center gap-2 max-lg:basis-full xl:min-w-[130px]">
              <span className="text-text2"><Icon name="search" /></span>
              <input id="search" type="search" aria-label="Search transactions" placeholder="Search title, note or amount" className="w-full min-w-0 bg-transparent text-[16px] outline-none lg:text-small" value={search} onChange={(e) => setSearch(e.target.value)} />
            </label>
            <div className="contents max-lg:strip max-lg:-mx-4 max-lg:flex max-lg:w-[calc(100%+32px)] max-lg:gap-2 max-lg:px-4 max-lg:py-1">
              <fieldset className="seg glass flex-none" style={{ borderRadius: 999 }}>
                <legend className="sr-only">Show</legend>
                {TYPES.map(([v, l]) => <label key={v}><input type="radio" name="show" className="sr-only" checked={type === v} onChange={() => setType(v)} />{l}</label>)}
              </fieldset>
              <PickSelect label="Category" className="square flex-none max-lg:rounded-full! max-w-[210px]" text={`Category: ${categoryName}`} on={category !== ""} value={category} onChange={setCategory}>
                <option value="">All</option>
                {categories.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                <option value="none">No category</option>
              </PickSelect>
              <PickSelect label="Source" className="square flex-none max-lg:rounded-full!" text={`Source: ${SOURCES[source as Transaction["source"]] ?? "All"}`} on={source !== ""} value={source} onChange={setSource}>
                <option value="">All</option>
                {Object.entries(SOURCES).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </PickSelect>
              <Link to="/repeats" className="cp square flex-none max-lg:rounded-full!"><Icon name="repeat" size={16} />Repeats{repeats.data && repeats.data.length > 0 && <span className="num text-text2">{repeats.data.length}</span>}</Link>
            </div>
          </div>

          {!loadError && !cut && b && (list.isError || isCopy(list.dataUpdatedAt)) && <Stale time={list.dataUpdatedAt ? loadedAt(list.dataUpdatedAt, b.timezone) : null} onRetry={reload} />}
          {loadError || cut ? (
            <LoadFailed what={`${monthName(month)}'s transactions`} error={loadError} onRetry={reload} copy={!past} />
          ) : !list.data || !b ? (
            <LoadingRows key={month} what={`${monthName(month)}'s transactions`} />
          ) : shown.length === 0 ? (
            filtered ? (
              <NoMatch key={search} search={search.trim()} all={restore_?.search === search} query={wanted} row={monthRow}
                month={month} guess={closestWord(search, all.map((t) => t.title))} onSearch={(text) => { setSearch(text); focusSearch(); }} filters={[
                ...(category ? [{ name: categoryName, clear: () => { setCategory(""); focusSearch(); } }] : []),
                ...(type !== "all" ? [{ name: type === "expense" ? "Expenses" : "Income", clear: () => { setType("all"); focusSearch(); } }] : []),
                ...(source ? [{ name: SOURCES[source as Transaction["source"]], clear: () => { setSource(""); focusSearch(); } }] : []),
              ]} />
            ) : (
              <Empty title={past ? `Nothing was logged in ${monthName(month)}` : `No expenses in ${monthName(month)} yet`} action={<>
                <button type="button" className="btn" onClick={() => (roomy ? setStart({ type: "expense" }) : setAdding({}))}>Add an expense</button>
                {wide && <span className="flex items-center gap-1.5 text-caption text-text2">or press <kbd className="kbd h-6!">N</kbd> anywhere</span>}
              </>}>{past ? "You can still add something you missed." : "Each one becomes a planet in the Milky Way on Home. Add the first and today's number starts moving."}</Empty>
            )
          ) : (
            <div className="glass px-5 pb-3 pt-3.5">
              <div className="flex justify-between gap-3 text-caption text-text2">
                <span role="status">{everywhere === search && q ? "All months" : filtered ? `Showing ${shown.length} of ${all.length}` : `Showing all ${all.length}`} · Category: {categoryName} · Source: {SOURCES[source as Transaction["source"]] ?? "All"}</span>
                {wide && <span className="flex-none">Click a row to edit it here</span>}
              </div>
              {q && (
                <button type="button" aria-pressed={everywhere === search} className="btn btn-text px-0!" onClick={() => setEverywhere(everywhere === search ? null : search)}>{everywhere === search ? `Only ${monthName(month)}` : "Search all months"}</button>
              )}
              {everywhere === search && q ? <AllMonths search={search.trim()} query={wanted} row={monthRow} /> : groupByDay(shown).map((d) => (
                <section key={d.date} aria-label={dayTitle(d.date, b.today)}>
                  <div className="flex items-center justify-between pb-1.5 pt-3.5">
                    <h2 className="text-small font-semibold">{dayTitle(d.date, b.today)}</h2>
                    <span className="num amt text-caption text-text2">{d.total > 0 ? "+" : d.total < 0 ? "−" : ""}{formatMoney(Math.abs(d.total), b.currency)}</span>
                  </div>
                  {d.items.map((t) => (
                    <TransactionRow
                      key={t.id} t={t} category={byId.get(t.categoryId ?? "")} currency={b.currency} timeZone={b.timezone} repeats={every.get(t.recurringRuleId ?? "")}
                      flag={failed?.tx.id === t.id ? "repeat-off" : drafts[t.id] ? "draft" : undefined} selected={panel?.id === t.id || failed?.tx.id === t.id} fresh={fresh === t.id} onOpen={() => open(t)}
                    />
                  ))}
                </section>
              ))}
            </div>
          )}
        </section>

        {b && editing && (
          <TransactionPanel
            key={editing.id} inline={wide} editing={editing} kept={drafts[editing.id]} currency={b.currency} timeZone={b.timezone}
            onClose={close} onDelete={(t) => void onDelete(t)} onViewReceipt={(t) => setViewing(t.id)}
            onSaved={(t) => { setPanel(wide || t.localDate.slice(0, 7) === month ? t : null); land(t); }}
            onKeep={(v) => keep(editing.id, v)}
          />
        )}
        {!b && roomy && !wide && !loadError && !cut && <span className="skeleton h-[242px] rounded-[26px]!" aria-hidden="true" />}
        {b && roomy && !(wide && editing) && (
          <aside className="panel glass max-lg:static! max-lg:max-h-none!" aria-label="Summary">
            {failed ? <RepeatFailed key={failed.tx.id} failed={failed} today={b.today} currency={b.currency} onDone={() => setFailed(null)} />
              : m ? <MonthSummary b={m} past={past} month={month} count={list.data && all.length} bills={bills} income={list.data && all.filter((t) => t.type === "income" && t.reviewStatus === "approved").reduce((s, t) => s + t.amount, 0)} />
              : <p role="status" className="text-small text-text2">{closed.isError ? `Couldn't load ${monthName(month)}'s totals. ${errorText(closed.error, "Try again.")}` : "Loading…"}</p>}
          </aside>
        )}
      </div>

      {adding && b && (
        <TransactionPanel draft={adding.draft} defaultDate={past ? lastDay : undefined} currency={b.currency} timeZone={b.timezone} onClose={() => setAdding(null)} onSaved={saved} />
      )}
      {viewing && b && (
        <ReceiptViewer list={receipts} id={viewing} currency={b.currency} onMove={setViewing} onClose={() => setViewing(null)} about={(t) => [byId.get(t.categoryId ?? "")?.name ?? "No category", paymentLabel(t.paymentMethod)].filter(Boolean).join(" · ")} />
      )}
      {remove.isError ? (
        <Notice wrong raised={undo.open} onClose={() => remove.reset()}>Couldn't delete it. {errorText(remove.error, "Try again.")}</Notice>
      ) : landed && elsewhere && !undo.open && (
        elsewhere === "month" ? (
          <Notice action={`Show ${monthName(landed.localDate.slice(0, 7))}`} onAction={() => { clear(); go(landed.localDate.slice(0, 7)); }} onClose={() => setLanded(null)}>{quoted(landed.title)} is in {monthTitle(landed.localDate.slice(0, 7))}.</Notice>
        ) : (
          <Notice action="Clear filters" onAction={() => { clear(); setLanded(null); }} onClose={() => setLanded(null)}>{quoted(landed.title)} is saved, but your filters hide it.</Notice>
        )
      )}
    </Shell>
  );
}

function NoMatch({ search, all, query, row, month, guess, filters, onSearch }: { search: string; /** Start with every month searched. */ all: boolean; query: TransactionSearch; row: (t: Transaction) => ReactNode; month: string; guess: { word: string; count: number } | null; filters: { name: string; clear: () => void }[]; onSearch: (text: string) => void }) {
  const names = filters.map((f) => f.name).join(", ");
  const [everywhere, setEverywhere] = useState(all);
  const results = useRef<HTMLDivElement>(null);
  const asked = useRef(false);
  useEffect(() => { if (everywhere && asked.current) results.current?.focus(); }, [everywhere]);
  return (
    <div role="status" className="glass flex flex-col items-start gap-3 p-[22px] lg:p-9">
      <h2 className="text-h3 font-semibold wrap-anywhere">{search ? `No transactions match “${search}”${names && ` in ${names}`}` : `No transactions in ${names}`}</h2>
      <p className="text-small text-text2">{search ? "Searched titles, notes and amounts" : "Looked"} in {monthName(month)}.</p>
      {guess && (
        <button type="button" className="flex min-h-[52px] w-full cursor-pointer items-center justify-between gap-3 rounded-2xl border border-borderStrong px-3.5 text-left" onClick={() => onSearch(guess.word)}>
          <span className="text-small">Did you mean <b>{guess.word}</b>?</span><span className="text-caption text-text2">{guess.count} in {monthName(month)}</span>
        </button>
      )}
      {search && !everywhere && (
        <button type="button" className="flex min-h-[52px] w-full cursor-pointer items-center rounded-2xl border border-borderStrong px-3.5 text-left text-small" onClick={() => { asked.current = true; setEverywhere(true); }}>Search all months</button>
      )}
      {everywhere && (
        <div ref={results} tabIndex={-1} className="w-full outline-none">
          <AllMonths search={search} query={query} row={row} />
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {search && <button type="button" className="btn btn-outline min-h-11!" onClick={() => onSearch("")}>Clear search</button>}
        {filters.map((f) => <button key={f.name} type="button" className="cp" data-on="true" aria-label={`Remove filter: ${f.name}`} onClick={f.clear}>{f.name}<Icon name="close" size={14} /></button>)}
      </div>
    </div>
  );
}

/** Matches from every month, newest first. */
function AllMonths({ search, query, row }: { search: string; query: TransactionSearch; row: (t: Transaction) => ReactNode }) {
  const found = useSearchTransactions(query);
  return (
    <>
          {found.data ? (
            <>
              <p className="text-small font-semibold">{found.data.length === 0 ? "Nothing in any month" : found.data.length === SEARCH_LIMIT ? `The newest ${SEARCH_LIMIT} matches in all months` : `${found.data.length} ${found.data.length === 1 ? "match" : "matches"} in all months`}</p>
              {/\d/.test(search) && /^[₹\d.,\s]+$/.test(search) && <p className="text-caption text-text2">Across all months an amount has to match exactly.</p>}
              {found.data.map(row)}
            </>
          ) : found.isError ? (
            <p role="alert" className="flex flex-wrap items-center gap-2 text-small">Couldn't search the other months. {errorText(found.error, "")}<button type="button" className="btn btn-text" onClick={() => void found.refetch()}>Try again</button></p>
          ) : <LoadingRows what="matches from all months" rows={3} className="" />}
    </>
  );
}

const Line = ({ k, children }: { k: string; children: ReactNode }) => (
  <div className="flex min-h-10 items-center justify-between gap-3 border-t border-border"><dt className="text-small text-text2">{k}</dt><dd className="num amt text-small font-semibold">{children}</dd></div>
);

function MonthSummary({ b, past, month, income, bills, count }: { b: BudgetData; past: boolean; month: string; bills: number; income?: number; count?: number }) {
  const money = (n: number, c: CurrencyCode = b.currency) => (n < 0 ? `−${formatMoney(-n, c)}` : formatMoney(n, c));
  const name = monthName(month);
  const spent = b.spentBeforeToday + b.spentToday;
  const setup = b.health === "unconfigured";
  if (past && count === 0) {
    return (
      <div className="flex flex-col gap-3">
        <h2 className="font-semibold">{monthTitle(month)}</h2>
        <p className="text-small text-text2">Nothing was logged in {name}, so there are no totals to show.</p>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-3">
      <h2 className="font-semibold">{past ? `${monthTitle(month)} · closed` : `${name} so far`}</h2>
      <dl className="max-lg:grid max-lg:grid-cols-2 max-lg:gap-x-8">
        {income !== undefined && <Line k={past ? `Income in ${name}` : "Income"}>{money(income)}</Line>}
        <Line k={`Spent in ${name}`}>{money(spent)}</Line>
        {bills > 0 && <Line k="Bills, not pocket money">{money(bills)}</Line>}
        {!setup && (past ? (
          <>
            <Line k="Pocket money">{money(b.pool)}</Line>
            <Line k={b.poolRemaining < 0 ? "Over by" : "Left over"}>{money(Math.abs(b.poolRemaining))}</Line>
            <Line k="Days under budget">{daysUnderBudget(b.timeline)} of {b.timeline.filter((d) => !d.noBudget).length}</Line>
          </>
        ) : (
          <>
            <Line k="Left this month">{money(Math.max(0, b.poolRemaining))}</Line>
            {b.emergencyUsed > 0 && <Line k="From your emergency fund">{money(b.emergencyUsed)}</Line>}
            <Line k="Today's allowance">{money(b.dailyAllowance)}</Line>
            <Line k="Left today">{money(leftToday(b))}</Line>
          </>
        ))}
      </dl>
      <p className="text-caption text-text2">{setup && past && b.plan.some((v) => v.settings.monthlySalary > 0) ? "Your budget hadn't started yet." : setup ? <>No budget yet. <Link className="link text-caption!" to="/settings/budget">Set it up</Link></> : past ? `Compared with the budget you had in ${name}.` : `${b.daysRemaining} ${b.daysRemaining === 1 ? "day" : "days"} left · ${shortDate(b.today)}`}</p>
      {!setup && !past && (income ?? 0) > settingsOn(b.plan, b.today).monthlySalary && <p className="text-caption text-text2">Extra income is recorded but doesn't change your daily amount. That still comes from your budget in Settings.</p>}
      <p className="text-caption text-text2 max-lg:hidden">Pick any row on the left to edit it.</p>
    </div>
  );
}
