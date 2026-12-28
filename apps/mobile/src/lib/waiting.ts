import { sortNotes, toSpendEntry, type BudgetData, type Category, type Note, type NoteInput, type Task, type Transaction } from "@financetask/api";
import { budgetOn, planTimeline, toLocalDate, type TaskInput, type TransactionInput } from "@financetask/core";

/** Something added or written on the phone that the server doesn't have yet. Its id is made here, so sending it twice can't make two. */
export type Waiting = { id: string; at: string; /** Why the server refused it. */ error?: string; /** It was deleted here, and then that was undone. */ back?: boolean } & (
  | { kind: "transaction"; input: TransactionInput; source: "manual" | "shared_sms" }
  | { kind: "task"; input: TaskInput }
  | { kind: "note"; input: NoteInput; /** When the server's version it was written on was saved; none for a new note. */ base?: string; /** What was sent without an answer: the server may have one of these, and it is this phone's own. */ tried?: { title: string; body: string }[] }
);

export const nameOf = (w: Waiting): string => w.input.title.trim() || (w.kind === "note" ? w.input.body.trim().split("\n")[0] || "Untitled note" : "Untitled");

const toTransaction = (w: Extract<Waiting, { kind: "transaction" }>, zone: string): Transaction => ({
  id: w.id, type: w.input.type, amount: w.input.amount, title: w.input.title, categoryId: w.input.categoryId, occurredAt: w.input.occurredAt,
  localDate: toLocalDate(new Date(w.input.occurredAt), zone), source: w.source, reviewStatus: "approved", paymentMethod: w.input.paymentMethod ?? null,
  notes: w.input.notes ?? null, receiptPath: null, recurringRuleId: null,
});
const toTask = (w: Extract<Waiting, { kind: "task" }>): Task => ({
  id: w.id, title: w.input.title, status: w.input.status, priority: w.input.priority, dueAt: w.input.dueAt, description: w.input.description ?? null,
  remindMinutesBefore: w.input.remindMinutesBefore, repeat: w.input.repeat, categoryId: w.input.categoryId, tags: w.input.tags,
  notDoneReason: null, completedAt: w.input.status === "done" ? w.at : null, updatedAt: w.at, followsId: null, seriesAnchor: null,
});

/** `sent`: ids the server already has, for when only its answer got lost. */
interface With { waiting: Waiting[]; categories: Category[]; zone: string; now: Date; sent: Set<string> }

/** What a list or the budget looks like with everything that waits counted in. Returns the same object when nothing changes. */
export function withWaiting(key: readonly unknown[], data: unknown, { waiting, categories, zone, now, sent }: With): unknown {
  const [what, which] = key as [string, string?];
  if (what === "transactions" || what === "budget") {
    const own = waiting.flatMap((w) => (w.kind === "transaction" && !sent.has(w.id) ? [toTransaction(w, zone)] : []));
    if (what === "transactions") {
      if (!/^\d{4}-\d{2}$/.test(which ?? "")) return data;
      const mine = own.filter((t) => t.localDate.startsWith(which!));
      return mine.length === 0 ? data : [...mine, ...(data as Transaction[])].sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));
    }
    const b = data as BudgetData;
    // "auto" is today, also when this was loaded yesterday.
    const today = which === "auto" ? toLocalDate(now, zone) : b.today;
    const kinds = new Map(categories.map((c) => [c.id, c]));
    const more = own.filter((t) => t.localDate.slice(0, 7) === today.slice(0, 7)).map((t) => toSpendEntry(t, kinds));
    if (more.length === 0 && today === b.today) return data;
    const spends = [...b.spends.filter((s) => s.localDate.slice(0, 7) === today.slice(0, 7)), ...more];
    return { ...b, spends, ...budgetOn(b.plan, spends, today), today, timeline: planTimeline(b.plan, spends, today) };
  }
  if (what === "tasks") {
    const list = data as Task[], own = waiting.flatMap((w) => (w.kind === "task" && !list.some((t) => t.id === w.id) ? [toTask(w)] : []));
    if (own.length === 0 || which === "due") return data;
    const all = [...list, ...own].sort((a, b) => (a.dueAt ?? "9").localeCompare(b.dueAt ?? "9"));
    return which === "open" ? all.filter((t) => t.status === "todo" || t.status === "in_progress").slice(0, key[2] as number) : all;
  }
  if (what === "notes") {
    const own = waiting.flatMap((w) => (w.kind === "note" ? [{ ...w.input, updatedAt: w.at }] : []));
    return own.length === 0 ? data : sortNotes([...own, ...(data as Note[]).filter((n) => !own.some((o) => o.id === n.id))]);
  }
  return data;
}
