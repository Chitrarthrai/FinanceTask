import type { BudgetData, Card } from "@financetask/api";
import { clock, effectOn, formatMoney, nearDate, dueText } from "@financetask/core";
import { Icon } from "./Icon";

/** Something the AI suggests. Only Confirm saves it. */
export function ProposalCard({ card, b, onConfirm, onUndo, onEdit }: { card: Card; b: BudgetData; onConfirm: () => void; onUndo: () => void; onEdit: () => void }) {
  const { ready, at } = card, busy = at === "busy";
  const money = ready.kind === "money" ? ready : null;
  const what = money ? (money.input.type === "income" ? "income" : "expense") : "task";
  const effect = at === "open" || busy ? effectOn(ready, b) : null;
  return (
    <section aria-label={`Proposed ${what}: ${ready.input.title}`} className="flex flex-col gap-2 rounded-[20px] border border-(--past) bg-(--past-bg) p-4">
      <p className="flex items-center gap-1.5 font-mono text-[12px] font-bold uppercase text-(--past)">{at === "saved" ? <><Icon name="check" size={14} />{money ? "Added" : "Task added"}</> : at === "undone" ? "Not saved" : `Add ${what}? · not saved yet`}</p>
      <p className="flex items-baseline justify-between gap-3">
        <span className="wrap-anywhere min-w-0 text-small font-semibold">{ready.input.title}</span>
        {money && <b className="num amt flex-none text-[22px] font-bold">{money.input.type === "income" ? "+" : ""}{formatMoney(money.input.amount, b.currency)}</b>}
      </p>
      <p className="text-caption text-text2">{money ? [money.category?.name ?? "No category", nearDate(money.date, b.today), clock(money.input.occurredAt, b.timezone)].join(" · ") : ready.kind === "task" && ready.input.dueAt ? `Due ${dueText(ready.input.dueAt, b.timezone, b.today)} · with a reminder` : "No date"}</p>
      {effect && <p className="amt text-caption text-text2">{effect}</p>}
      {card.note && <p className="text-caption text-text2">{card.note}</p>}
      {card.problem && <p role="alert" className="text-[13px] text-danger">{card.problem}</p>}
      {(at === "open" || busy) && <div className="mt-1 flex gap-2"><button type="button" className="btn flex-1" disabled={busy} onClick={onConfirm}>{busy ? "Saving…" : "Confirm"}</button><button type="button" className="btn btn-outline" disabled={busy} onClick={onEdit}>Edit</button></div>}
      {at === "saved" && <button type="button" className="btn btn-text -ml-3 self-start" onClick={onUndo}>Undo</button>}
    </section>
  );
}
