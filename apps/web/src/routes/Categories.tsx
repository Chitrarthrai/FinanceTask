import { side } from "../lib/side";
import { categoryUse, plannedCosts, pocketSpendByCategory, useBudget, useCategories, useDeleteCategory, useSaveCategory, useTransactions, type BudgetData, type Category, type CategoryUse } from "@financetask/api";
import { costStatus, formatMoney, formatMoneyShort, monthName, monthRange, monthTitle, nearDate, percentOf, settingsOn, shortDate, type LocalDate } from "@financetask/core";
import { useMemo, useState, type CSSProperties } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { categoryColor } from "../lib/format";
import { any, NONE, useKept } from "../lib/kept";
import { useUndo } from "../lib/undo";
import { useOnline } from "../lib/useOnline";
import { useWide } from "../lib/useWide";
import { CategoryIcon } from "../ui/CategoryIcon";
import { DemoBanner } from "../ui/Demo";
import { Icon } from "../ui/Icon";
import { monthIn, MonthNav } from "../ui/MonthNav";
import { Notice } from "../ui/Notice";
import { Ring } from "../ui/Ring";
import { Shell } from "../ui/Shell";
import { Empty, LoadFailed, LoadingRows } from "../ui/States";
import { TransactionPanel } from "../ui/TransactionPanel";
import { DeleteCategory } from "./categories/Delete";
import { CategoryForm, draftOf, groupName, GROUPS, sameDraft, type CategoryDraft } from "./categories/Form";

const NEAR = 0.85; // of a limit: the same line Home warns at
const NEW = "new";
const PLANETS = 10; // more would overlap
const focusCategory = (id: string) => requestAnimationFrame(() => (document.querySelector<HTMLElement>(`[data-category="${id}"]`) ?? document.getElementById("new-category"))?.focus());

/** Where a bill stands in this month: "paid 1 Dec", "due 28 Dec". */
function billState(u: CategoryUse, day: LocalDate): string | null {
  if (u.kind !== "fixed" && u.kind !== "variable") return null;
  const one = u.lines.length === 1 ? costStatus(u.lines[0], u.payments, day) : null;
  const last = u.payments.map((p) => p.localDate).sort().at(-1);
  if (last && (u.kind === "variable" || (u.planned ?? 0) <= u.spent)) return `paid ${shortDate(last)}`;
  return one?.due && one.due >= day ? `due ${nearDate(one.due, day)}` : u.spent === 0 ? "nothing paid yet" : null;
}

function Orbit({ uses, spent, pool, b, onEdit }: { uses: CategoryUse[]; spent: number; pool: number | null; b: BudgetData; onEdit: (c: Category) => void }) {
  const pocket = uses.filter((u) => u.kind === "pocket").sort((x, y) => y.spent - x.spent);
  const most = Math.max(1, ...pocket.map((u) => u.spent));
  const shown = pocket.slice(0, PLANETS);
  return (
    <>
      <div className="relative mx-auto aspect-[1.9] w-full max-w-[600px] lg:max-xl:aspect-[1.35] max-sm:aspect-[1.55]">
        <span aria-hidden="true" className="absolute inset-[8%_4%] rounded-[50%] border border-border opacity-60" />
        <span aria-hidden="true" className="absolute inset-[16%_10%] rounded-[50%] border border-dashed border-borderStrong opacity-60" />
        <p className="absolute left-1/2 top-1/2 grid size-[118px] -translate-x-1/2 -translate-y-1/2 place-content-center rounded-full border border-borderStrong bg-(--fill-raised) text-center max-sm:size-[84px]">
          <span className="num amt text-[20px] font-semibold max-sm:text-[14px]">{formatMoneyShort(spent, b.currency)}</span>
          <span className="text-caption text-text2">{pool !== null && <span className="max-sm:hidden">of <span className="amt">{formatMoneyShort(pool, b.currency)}</span> </span>}pocket</span>
        </p>
        {shown.map((u, i) => {
          const angle = (i / shown.length) * 2 * Math.PI - Math.PI / 3;
          const size = 26 + 18 * Math.sqrt(u.spent / most);
          return (
            <button key={u.category.id} type="button" onClick={() => onEdit(u.category)} aria-label={`Edit ${u.category.name}`} className="absolute grid min-h-11 w-[84px] -translate-x-1/2 -translate-y-1/2 cursor-pointer place-items-center gap-0.5 rounded-xl max-sm:w-11" style={{ left: `${50 + 40 * Math.cos(angle)}%`, top: `${50 + 34 * Math.sin(angle)}%` }}>
              <span className="bead" style={{ width: size, height: size, "--c": categoryColor(u.category.color), boxShadow: `0 0 16px color-mix(in srgb, ${categoryColor(u.category.color)} 45%, transparent)` } as CSSProperties} />
              <span className="max-w-full truncate text-caption font-semibold max-sm:hidden">{u.category.name}</span>
            </button>
          );
        })}
      </div>
      <p className="text-center text-caption text-text2">{shown.length === 0 ? "No pocket categories yet." : `Bigger means more spent.${pocket.length > PLANETS ? ` The ${PLANETS} biggest are shown.` : ""} Bills and income are in the list.`}</p>
    </>
  );
}

export function Categories() {
  const wide = useWide();
  const online = useOnline();
  const [params, setParams] = useSearchParams();
  const budget = useBudget();
  const b = budget.data;
  const thisMonth = b?.today.slice(0, 7) ?? new Date().toISOString().slice(0, 7);
  const month = monthIn(params.get("month"), thisMonth);
  const past = month < thisMonth;
  const lastDay = monthRange(month).end;
  const closed = useBudget(past ? lastDay : undefined);
  const list = useTransactions(month);
  const running = useTransactions(thisMonth);
  const categories = useCategories();
  const undo = useUndo();
  const save = useSaveCategory();
  const remove = useDeleteCategory();
  const [open, setOpen] = useState<string | null>(null);
  const [drafts, setDrafts] = useKept<Record<string, CategoryDraft>>("categories", NONE, any);
  const [deleting, setDeleting] = useState<Category | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [spending, setSpending] = useState(false);

  const day = past ? lastDay : b?.today;
  const uses = useMemo(() => (b && day && categories.data && list.data ? categoryUse(categories.data, list.data, settingsOn(b.plan, day), day) : null), [b, day, categories.data, list.data]);
  const loose = useMemo(() => (day && categories.data && list.data ? (pocketSpendByCategory(list.data, categories.data, day).find((r) => r.id === null)?.amount ?? 0) : 0), [day, categories.data, list.data]);
  const m = past ? closed.data : b;
  const spent = m ? m.spentBeforeToday + m.spentToday : null;
  const pool = m && m.health !== "unconfigured" ? m.pool : null;
  const money = (v: number) => formatMoneyShort(v, b!.currency);

  const drop = (id: string) => setDrafts((d) => { const next = { ...d }; delete next[id]; return next; });
  const show = (id: string) => { setSaid(null); setOpen(id); };
  const close = () => { if (open) focusCategory(open); setOpen(null); };
  const editing = open && open !== NEW ? uses?.find((u) => u.category.id === open) : undefined;
  const saved = (c: Category, was?: Category) => {
    drop(was?.id ?? NEW);
    setOpen(null);
    focusCategory(c.id);
    undo.offer(was
      ? { title: `Saved “${c.name}”`, detail: was.kind === c.kind ? "Every page shows it now" : "Its new group counts from tomorrow", run: async () => { await save.mutateAsync({ id: was.id, input: { name: was.name, kind: was.kind, color: was.color ?? draftOf(was).color, icon: was.icon, monthlyLimit: was.monthlyLimit } }); } }
      : { title: `Added “${c.name}”`, detail: "You can pick it for transactions now", run: async () => { await remove.mutateAsync({ id: c.id, then: "empty" }); } });
  };

  const missing = !uses || !b;
  const error = (!b && budget.error) || (!categories.data && categories.error) || (!list.data && list.error);
  const panel = open !== null && b && categories.data && running.data && (open === NEW || editing) && (
    <CategoryForm
      key={open} use={editing} draft={drafts[open] ?? draftOf(editing?.category)} inline={wide} b={b} month={month} now={!past} categories={categories.data} transactions={running.data}
      onDraft={(d) => (sameDraft(d, draftOf(editing?.category)) ? drop(open) : setDrafts((all) => ({ ...all, [open]: d })))}
      onClose={close} onCancel={() => { drop(open); close(); }} onSaved={saved} onEdit={(c) => show(c.id)} onDelete={() => setDeleting(editing!.category)}
    />
  );
  const newButton = <button type="button" id="new-category" className="btn min-h-11!" disabled={missing} onClick={() => show(NEW)}>+ New category</button>;

  const row = (u: CategoryUse) => {
    const c = u.category, share = u.planned ? u.spent / u.planned : null;
    const pct = share === null ? null : percentOf(u.spent, u.planned!);
    const state = billState(u, day!);
    const tone = u.kind !== "pocket" || share === null ? "text-text2" : share > 1 ? "text-danger" : share >= NEAR ? "text-warning" : "text-text2";
    return (
      <div key={c.id} className={`flex min-h-[62px] items-center gap-3 border-t border-border first:border-t-0 ${open === c.id ? "-mx-3 rounded-2xl border-transparent! bg-(--pill) px-3" : ""}`}>
        <Ring share={share ?? (u.spent > 0 ? 1 : 0)} color={categoryColor(c.color)}><span className="text-text2"><CategoryIcon name={c.icon} size={15} /></span></Ring>
        <Link to={`/transactions?category=${c.id}${past ? `&month=${month}` : ""}`} aria-label={`${c.name}, ${u.count} ${u.count === 1 ? "transaction" : "transactions"}`} className="flex min-h-11 min-w-0 flex-1 flex-col justify-center">
          <span className="truncate text-small font-semibold">{c.name}</span>
          <span className="num text-caption text-text2"><span className="amt">{money(u.spent)}</span>{u.planned !== null && <> of <span className="amt">{money(u.planned)}</span>{u.kind === "variable" && u.lines.length > 0 && " est."}</>}{state && ` · ${state}`}{!past && c.kind !== u.kind && ` · ${groupName(c.kind)} from tomorrow`}{drafts[c.id] && <span className="text-warning"> · not saved</span>}</span>
        </Link>
        {pct !== null && <span className={`num flex-none text-caption font-semibold ${tone}`}>{pct}%{share! > 1 && u.kind === "pocket" && <span className="sr-only">, over its limit</span>}</span>}
        <button type="button" data-category={c.id} className="btn btn-text flex-none" aria-label={`Edit ${c.name}`} onClick={() => show(c.id)}>Edit</button>
      </div>
    );
  };
  const summary = (kind: CategoryUse["kind"], rows: CategoryUse[]) => {
    const total = rows.reduce((s, u) => s + u.spent, 0), held = kind === "fixed" || kind === "variable" ? settingsOn(b!.plan, day!)[kind] : [], planned = plannedCosts(held, rows); // as in Reports
    if (kind === "pocket") return spent === null ? null : <><span className="amt">{money(spent)}</span>{pool !== null && <> of <span className="amt">{money(pool)}</span></>}</>;
    if (kind === "income" || planned === 0) return <span className="amt">{money(total)}</span>;
    return <><span className="amt">{money(total)}</span> of <span className="amt">{money(planned)}</span>{kind === "variable" && " est."}</>;
  };
  // With room for two columns the bills go under the picture, so neither side ends far above the other.
  const split = wide && !panel && Boolean(uses?.some((u) => u.kind === "pocket") || loose > 0);
  const groupsOf = (kinds: CategoryUse["kind"][]) => uses && (
    <div ref={side} className="side flex min-w-0 flex-col gap-3.5">
      {panel && wide && <div className="flex items-center justify-between gap-3"><h2 className="font-semibold">{monthName(month)} categories</h2>{newButton}</div>}
      {GROUPS.filter(([k]) => kinds.includes(k)).map(([k, name]) => {
        const rows = uses.filter((u) => u.kind === k).sort((x, y) => y.spent - x.spent || x.category.name.localeCompare(y.category.name));
        if (rows.length === 0 && !(k === "pocket" && loose > 0)) return null;
        return (
          <section key={k} aria-label={name} className="glass px-[18px] pb-1.5 pt-2.5">
            <h2 className="flex min-h-10 items-center justify-between gap-3 border-b border-border font-semibold">{name}<span className="num text-caption font-normal text-text2">{summary(k, rows)}</span></h2>
            {rows.map(row)}
            {k === "pocket" && loose > 0 && (
              <Link to={`/transactions?category=none${past ? `&month=${month}` : ""}`} className="flex min-h-[62px] items-center gap-3 border-t border-border">
                <Ring share={1} color="var(--color-text2)" /><span className="min-w-0 flex-1"><b className="block text-small font-semibold">No category</b><span className="num amt text-caption text-text2">{money(loose)}</span></span><span className="btn btn-text">Sort them</span>
              </Link>
            )}
          </section>
        );
      })}
    </div>
  );

  return (
    <Shell kicker={wide ? `Money · ${monthTitle(month)}` : undefined} title={wide ? "Categories" : "Money"} onAdd={() => setSpending(true)}>
      <DemoBanner />
      <MonthNav month={month} thisMonth={thisMonth} onGo={(to) => setParams(to === thisMonth ? {} : { month: to })} />
      {missing && (error || !online) ? <LoadFailed what="your categories" error={error} onRetry={() => { void budget.refetch(); void categories.refetch(); void list.refetch(); }} />
        : missing ? <LoadingRows what="your categories" />
        : uses.length === 0 ? <Empty title="No categories yet" action={newButton}>Group your spending to see where it goes.</Empty>
        : (
          <div className="grid items-start gap-5 lg:grid-cols-2">
            {!(panel && wide) && <div ref={side} className="side flex min-w-0 flex-col gap-3.5">
              <section aria-label={`${monthName(month)} system`} className="glass p-[18px] lg:p-6">
                <div className="mb-2 flex items-center justify-between gap-3"><h2 className="font-semibold">{monthName(month)} system</h2>{newButton}</div>
                {spent !== null && <Orbit uses={uses} spent={spent} pool={pool} b={b} onEdit={(c) => show(c.id)} />}
              </section>
              {split && groupsOf(["fixed", "income"])}
            </div>}
            {groupsOf(split ? ["variable", "pocket"] : ["fixed", "variable", "pocket", "income"])}
            {panel}
          </div>
        )}
      {deleting && b && categories.data && (
        <DeleteCategory
          category={deleting} others={categories.data.filter((c) => c.id !== deleting.id && (c.kind === "income") === (deleting.kind === "income"))}
          here={editing && editing.count > 0 ? `${editing.count} in ${monthName(month)}, ${formatMoney(editing.spent, b.currency)}` : null}
          onDone={(text) => { drop(deleting.id); setDeleting(null); setOpen(null); setSaid(text); focusCategory(""); }} onClose={() => setDeleting(null)}
        />
      )}
      {spending && b && <TransactionPanel currency={b.currency} timeZone={b.timezone} onClose={() => setSpending(false)} />}
      {said && <Notice raised={undo.open} onClose={() => setSaid(null)}><span className="inline-flex items-center gap-2"><Icon name="check" size={16} />{said}</span></Notice>}
    </Shell>
  );
}
