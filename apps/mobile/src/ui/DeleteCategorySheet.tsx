import { useCategoryCount, useDeleteCategory, type AfterDelete, type Category } from "@financetask/api";
import { errorText } from "@financetask/core";
import { useState } from "react";
import { Button, Choice, Loaded, T } from "./kit";
import { Sheet } from "./Sheet";

/** Asks where its transactions should go. There is no Undo for this, so the question says everything first. */
export function DeleteCategorySheet({ category, all, onClose, onDone }: { category: Category; all: Category[]; onClose: () => void; onDone: (said: string) => void }) {
  const others = all.filter((c) => c.id !== category.id && (c.kind === "income") === (category.kind === "income"));
  const count = useCategoryCount(category.id);
  const remove = useDeleteCategory();
  const [to, setTo] = useState(() => (others.find((c) => c.name.toLowerCase() === "other") ?? others[0])?.id ?? "");
  const target = others.find((c) => c.id === to);
  const submit = async (n: number) => {
    // Even an empty one hands over its tasks, repeats and remembered payees when it can.
    const then: AfterDelete = target ? { moveTo: target.id } : n > 0 ? { deleteTransactions: true } : "empty";
    try { const had = await remove.mutateAsync({ id: category.id, then }); onDone(`Deleted “${category.name}”.${had === 0 ? "" : target ? ` Its transactions are in ${target.name} now.` : " Its transactions were deleted too."}`); } catch { void count.refetch(); }
  };
  return (
    <Sheet title={`Delete “${category.name}”?`} busy={remove.isPending} onClose={onClose}>
      <Loaded query={count} what="its transactions">
        {(n) => (
          <>
            <T className="text-small text-text2">{n === 0 ? "It has no transactions, so no totals change." : `It has ${n} ${n === 1 ? "transaction" : "transactions"}. Where should ${n === 1 ? "it" : "they"} go?`}</T>
            {n > 0 && <Choice options={[...others.map((c) => ({ value: c.id, label: c.name })), { value: "", label: n === 1 ? "Delete it too" : `Delete all ${n} too` }]} value={to} onChange={setTo} />}
            {n > 0 && <T className="text-caption text-text2">{!target ? "They leave every total, in every month, and what repeats in it stops." : target.kind !== category.kind ? `${target.name} is in another group, so past totals and today's number can change.` : "Your totals stay the same."}</T>}
            <T className="text-caption text-text2">This can't be undone.</T>
            {remove.error && <T accessibilityRole="alert" className="text-small text-danger">{`Not deleted. ${errorText(remove.error, "Try again.")}`}</T>}
            <Button kind="danger" label={remove.isPending ? "Deleting…" : n === 0 ? "Delete" : target ? "Move & delete" : "Delete everything"} busy={remove.isPending} disabled={remove.isPending} onPress={() => void submit(n)} />
            <Button kind="outline" label="Keep it" disabled={remove.isPending} onPress={onClose} />
          </>
        )}
      </Loaded>
    </Sheet>
  );
}
