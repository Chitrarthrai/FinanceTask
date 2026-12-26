import { toSpendEntry, useCategoryCount, useSaveCategory, type BudgetData, type Category, type CategoryKind, type CategoryUse, type Transaction } from "@financetask/api";
import { addDays, amountAdvice, budgetOn, errorText, formatMoney, monthName, PALETTE, paletteSlot, parseAmount, type CategoryInput } from "@financetask/core";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { plain } from "../../lib/budgetForm";
import { categoryColor } from "../../lib/format";
import { CATEGORY_ICONS, CategoryIcon } from "../../ui/CategoryIcon";
import { symbolOf } from "../../ui/entry";
import { Icon } from "../../ui/Icon";
import { PanelFrame } from "../../ui/PanelFrame";

export const GROUPS = [
  ["fixed", "Fixed", "The same amount every month."],
  ["variable", "Variable", "A bill whose amount changes."],
  ["pocket", "Pocket", "Day-to-day spending. It comes out of today's number."],
  ["income", "Income", "Money coming in. Never counted as spending."],
] as const satisfies readonly (readonly [CategoryKind, string, string])[];
export const groupName = (k: CategoryKind) => GROUPS.find(([g]) => g === k)![1];

export interface CategoryDraft { name: string; kind: CategoryKind; color: string; icon: string | null; limit: string }
export const draftOf = (c?: Category): CategoryDraft => (c ? { name: c.name, kind: c.kind, color: c.color ?? PALETTE[7].color, icon: c.icon, limit: plain(c.monthlyLimit ?? 0) } : { name: "", kind: "pocket", color: PALETTE[7].color, icon: null, limit: "" });
export const sameDraft = (a: CategoryDraft, b: CategoryDraft) => a.name.trim() === b.name.trim() && a.kind === b.kind && a.color === b.color && a.icon === b.icon && a.limit.trim() === b.limit.trim();

/** What moving a category to another group does to tomorrow. Today and the days before keep the group they had. */
function GroupChange({ b, category, to, transactions, categories }: { b: BudgetData; category: Category; to: CategoryKind; transactions: Transaction[]; categories: Category[] }) {
  const tomorrow = addDays(b.today, 1);
  const known = transactions.filter((t) => t.reviewStatus === "approved" && t.type === "expense" && t.localDate <= b.today);
  const moved = { ...category, kind: to, kindHistory: [...(category.kindHistory ?? []).filter((h) => h.until < b.today), { kind: category.kind, until: b.today }] };
  const daily = (list: Category[]) => {
    const kinds = new Map(list.map((c) => [c.id, c]));
    return budgetOn(b.plan, known.map((t) => toSpendEntry(t, kinds)), tomorrow).dailyAllowance;
  };
  const before = daily(categories), after = daily(categories.map((c) => (c.id === category.id ? moved : c)));
  const spent = known.filter((t) => t.categoryId === category.id).reduce((s, t) => s + t.amount, 0);
  const money = (m: number) => <span className="num amt font-semibold">{formatMoney(m, b.currency)}</span>;
  return (
    <div role="status" className="flex flex-col gap-2 rounded-2xl border border-(--past) bg-(--past-bg) p-3.5 text-small">
      <b className="wrap-anywhere font-semibold">{category.name} moves from {groupName(category.kind)} to {groupName(to)}, from tomorrow</b>
      {before === after ? <p className="text-text2">Your daily amount stays the same.</p> : (
        <>
          <p className="text-text2">Its {money(spent)} this month {to === "pocket" ? "starts to count" : "stops counting"} against pocket money.</p>
          <p className="flex justify-between gap-3"><span>Today</span><span className="text-text2">unchanged</span></p>
          <p className="flex justify-between gap-3"><span>Tomorrow's daily amount</span><span>{money(before)} → {money(after)}</span></p>
        </>
      )}
      {to !== "pocket" && to !== "income" && <p className="text-caption text-text2">Nothing is held back for it until it is a cost in <Link className="link" to="/settings/budget">your budget</Link>.</p>}
    </div>
  );
}

export function CategoryForm({ use, draft, onDraft, inline, b, month, categories, transactions, now, onClose, onCancel, onSaved, onEdit, onDelete }: {
  /** The category being changed, with what went through it in `month`; missing for a new one. */
  use?: CategoryUse; draft: CategoryDraft; onDraft: (d: CategoryDraft) => void; inline: boolean; b: BudgetData; month: string; categories: Category[]; transactions: Transaction[];
  /** Whether `month` is the running one. */
  now: boolean; onClose: () => void; onCancel: () => void; onSaved: (c: Category, was?: Category) => void; onEdit: (c: Category) => void; onDelete: () => void;
}) {
  const id = useId();
  const nameRef = useRef<HTMLInputElement>(null);
  const save = useSaveCategory();
  const [tried, setTried] = useState(false);
  const category = use?.category;
  useEffect(() => { if (!category) nameRef.current?.focus(); }, [category]);
  const set = (c: Partial<CategoryDraft>) => { onDraft({ ...draft, ...c }); if (save.isError) save.reset(); };
  const name = draft.name.trim();
  const twin = categories.find((c) => c.id !== category?.id && c.name.trim().toLowerCase() === name.toLowerCase());
  const nameWrong = twin ? null : tried && !name ? "Give it a name." : null;
  const planned = Boolean(use?.lines.length) && (draft.kind === "fixed" || draft.kind === "variable");
  const limited = draft.kind !== "income" && !planned;
  const limit = draft.limit.trim() ? parseAmount(draft.limit) : null;
  const limitWrong = limited && draft.limit.trim() && limit === null ? amountAdvice(draft.limit) : null;
  const money = (m: number) => formatMoney(m, b.currency);
  const changed = !category || !sameDraft(draft, draftOf(category));
  const custom = category?.color && paletteSlot(category.color) === null ? category.color : null;
  const shared = categories.find((c) => c.id !== category?.id && categoryColor(c.color) === categoryColor(draft.color));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (save.isPending || twin || !name || limitWrong) return nameRef.current?.focus();
    const input: CategoryInput = { name, kind: draft.kind, color: draft.color, icon: draft.icon, monthlyLimit: limited ? limit : (category?.monthlyLimit ?? null) };
    try { onSaved(await save.mutateAsync({ id: category?.id, input }), category); } catch { /* shown below; the form keeps what was typed */ }
  };
  // The server refuses this move for a category in use: what was spent can't turn into income.
  const crossing = category !== undefined && (draft.kind === "income") !== (category.kind === "income");
  const count = useCategoryCount(crossing ? category.id : null).data;
  const stuck = crossing && (count ?? 0) > 0;
  const share = use?.planned ? use.spent / use.planned : null;
  return (
    <PanelFrame inline={inline} label={category ? `Edit ${category.name}` : "New category"} onClose={onClose}>
      <form onSubmit={(e) => void submit(e)} noValidate className="flex flex-col gap-3.5" onKeyDown={(e) => { if (e.key === "Escape" && inline) { e.stopPropagation(); onClose(); } }}>
        <div className="flex min-h-8 items-center gap-2">
          <h2 className="wrap-anywhere mr-auto font-semibold">{category ? `Edit ${category.name}` : "New category"}</h2>
          <span role="status" className="text-caption text-text2">{category && changed ? "Not saved yet" : ""}</span>
          <button type="button" className="round -my-1.5 -mr-2" aria-label="Close" onClick={onClose}><Icon name="close" /></button>
        </div>
        {use && use.planned !== null && share !== null && (
          <div className="flex flex-col gap-1.5 rounded-2xl border border-border p-3 text-small">
            <span><b className="num amt">{money(use.spent)}</b> used of <b className="num amt">{money(use.planned)}</b> {now ? "this month" : `in ${monthName(month)}`}</span>
            <span aria-hidden="true" className="h-2 overflow-hidden rounded-full bg-(--track)"><span className="block h-full rounded-full" style={{ width: `${Math.min(100, share * 100)}%`, background: categoryColor(category!.color) }} /></span>
            <span className="text-caption text-text2">{use.spent > use.planned ? <><span className="amt">{money(use.spent - use.planned)}</span> over</> : <><span className="amt">{money(use.planned - use.spent)}</span> left</>}</span>
          </div>
        )}
        <label className="label">Name<input ref={nameRef} className="field" autoComplete="off" maxLength={40} value={draft.name} aria-invalid={Boolean(twin || nameWrong)} aria-describedby={`${id}-name`} onChange={(e) => set({ name: e.target.value })} /></label>
        <p id={`${id}-name`} role="alert" className="-mt-2 text-caption text-danger empty:hidden">{twin ? <>You already have “{twin.name}”. Pick another name, or <button type="button" className="link" onClick={() => onEdit(twin)}>edit {twin.name}</button>.</> : nameWrong}</p>
        <fieldset className="flex flex-col gap-1.5">
          <legend className="mb-1.5 text-[13px] font-medium text-text2">Group</legend>
          <div className="seg glass" style={{ borderRadius: 999 }}>{GROUPS.map(([k, l]) => <label key={k} className="px-1! text-[13px]!"><input type="radio" name={`${id}-g`} className="sr-only" checked={draft.kind === k} onChange={() => set({ kind: k })} />{l}</label>)}</div>
          <p className="text-caption text-text2">{GROUPS.find(([k]) => k === draft.kind)![2]}</p>
        </fieldset>
        {stuck && <p role="alert" className="rounded-2xl border border-danger/40 bg-danger/10 p-3.5 text-small">{category.name} has {count} {count === 1 ? "transaction" : "transactions"}, so it can't change between spending and income. Make a new category for that instead.</p>}
        {category && draft.kind !== category.kind && !(crossing && count !== 0) && <GroupChange b={b} category={category} to={draft.kind} transactions={transactions} categories={categories} />}
        <fieldset>
          <legend className="mb-1.5 text-[13px] font-medium text-text2">Colour</legend>
          <div className="flex flex-wrap gap-2">
            {[...(custom ? [{ name: "Yours", color: custom }] : []), ...PALETTE].map((p) => (
              <label key={p.color} title={p.name} className="grid size-11 cursor-pointer place-items-center rounded-full border-2 border-transparent has-checked:border-primary has-focus-visible:outline-2 has-focus-visible:outline-(--focus)">
                <input type="radio" name={`${id}-c`} className="sr-only" aria-label={p.name} checked={categoryColor(draft.color) === categoryColor(p.color)} onChange={() => set({ color: p.color })} />
                <span className="bead size-[30px]" style={{ "--c": categoryColor(p.color) } as React.CSSProperties} />
              </label>
            ))}
          </div>
          {shared && <p className="mt-1 wrap-anywhere text-caption text-text2">{shared.name} has this colour too. The name and icon tell them apart.</p>}
        </fieldset>
        <fieldset>
          <legend className="mb-1.5 text-[13px] font-medium text-text2">Icon</legend>
          <div className="flex flex-wrap gap-2">
            {CATEGORY_ICONS.map(([k, l]) => (
              <label key={k} title={l} className="grid size-11 cursor-pointer place-items-center rounded-[14px] border border-borderStrong has-checked:border-2 has-checked:border-primary has-checked:bg-(--pill) has-focus-visible:outline-2 has-focus-visible:outline-(--focus)">
                <input type="radio" name={`${id}-i`} className="sr-only" aria-label={l} checked={draft.icon === k} onChange={() => set({ icon: k })} /><CategoryIcon name={k} size={20} />
              </label>
            ))}
          </div>
        </fieldset>
        {limited && (
          <label className="label">Monthly limit (optional)
            <span className="field flex items-center gap-1"><span aria-hidden="true">{symbolOf(b.currency)}</span><input className="num amt w-full min-w-0 bg-transparent font-medium outline-none" inputMode="decimal" autoComplete="off" placeholder="No limit" aria-invalid={Boolean(limitWrong)} aria-describedby={`${id}-limit`} value={draft.limit} onChange={(e) => set({ limit: e.target.value })} /></span>
          </label>
        )}
        <div id={`${id}-limit`} className="contents">
          {limitWrong && <p role="alert" className="-mt-2 text-caption text-danger">{limitWrong}</p>}
          {limited && now && limit !== null && use && use.spent > limit && <p role="status" className="-mt-2 text-caption text-warning">That's less than the <span className="amt">{money(use.spent)}</span> already spent. You can still save: it will show as over its limit until {monthName(month)} ends.</p>}
        </div>
        {planned && <p className="text-caption text-text2">Your budget holds back <span className="num amt">{money(use!.lines.reduce((s, l) => s + l.amount, 0))}</span> a month for it. Change that in <Link className="link" to="/settings/budget">Settings</Link>.</p>}
        {save.error && <p role="alert" className="text-caption text-danger">Not saved. {errorText(save.error, "Try again.")}</p>}
        <div className="flex flex-wrap gap-2">
          {category && <button type="button" className="btn btn-danger" onClick={onDelete}>Delete</button>}
          <button type="button" className="btn btn-outline" onClick={onCancel}>Cancel</button>
          <button type="submit" className="btn flex-1" disabled={save.isPending || !changed || stuck}>{save.isPending ? "Saving…" : save.error ? "Try again" : category ? "Save changes" : "Add category"}</button>
        </div>
      </form>
    </PanelFrame>
  );
}
