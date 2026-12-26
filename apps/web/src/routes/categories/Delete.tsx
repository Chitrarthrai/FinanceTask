import { useCategoryCount, useDeleteCategory, type AfterDelete, type Category } from "@financetask/api";
import { errorText } from "@financetask/core";
import { useEffect, useRef, useState, type FormEvent } from "react";

const many = (n: number) => `${n} ${n === 1 ? "transaction" : "transactions"}`;

/** Asks where its transactions should go. There is no Undo for this, so the question says everything first. */
export function DeleteCategory({ category, others, here, onDone, onClose }: { category: Category; /** Where they could go: the same side, spending or income. */ others: Category[]; /** "6 in December, ₹3,440" */ here: string | null; onDone: (said: string) => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { dialog.current?.showModal(); }, []);
  // Closing it first gives the focus back to the button that opened it.
  const shut = () => { dialog.current?.close?.(); onClose(); };
  const count = useCategoryCount(category.id);
  const remove = useDeleteCategory();
  const [to, setTo] = useState(() => (others.find((c) => c.name.toLowerCase() === "other") ?? others[0])?.id ?? "");
  const [all, setAll] = useState(others.length === 0);
  const n = count.data;
  const target = others.find((c) => c.id === to);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (n === undefined || remove.isPending) return;
    // Even an empty one hands over its tasks, repeats and remembered payees when it can.
    const then: AfterDelete = n > 0 && all ? { deleteTransactions: true } : target ? { moveTo: target.id } : "empty";
    try {
      const had = await remove.mutateAsync({ id: category.id, then });
      onDone(`Deleted “${category.name}”.${had === 0 ? "" : then !== "empty" && "moveTo" in then ? ` Its ${many(had)} ${had === 1 ? "is" : "are"} in ${target!.name} now.` : ` Its ${many(had)} ${had === 1 ? "was" : "were"} deleted too.`}`);
    } catch { void count.refetch(); /* shown below */ }
  };
  return (
    <dialog ref={dialog} role="alertdialog" aria-labelledby="delete-category" className="viewer glass-overlay max-w-[460px]" onCancel={(e) => { e.preventDefault(); if (!remove.isPending) shut(); }}>
      <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-3.5">
        <h2 id="delete-category" className="wrap-anywhere font-display text-h2 font-semibold">Delete “{category.name}”?</h2>
        {n === undefined ? (count.isError ? <p role="alert" className="text-small text-danger">Couldn't check its transactions. {errorText(count.error, "")} <button type="button" className="btn btn-text" onClick={() => void count.refetch()}>Try again</button></p> : <p role="status" className="text-small text-text2">Checking its transactions…</p>)
          : n === 0 ? <p className="text-small text-text2">It has no transactions, so no totals change.</p>
          : (
            <>
              <p className="amt text-small text-text2">It has {many(n)}{here && ` (${here})`}. Where should {n === 1 ? "it" : "they"} go?</p>
              {others.length > 0 && <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-small"><input type="radio" name="then" className="size-5 accent-(--color-primary)" checked={!all} onChange={() => setAll(false)} />Move to
                <select aria-label="Move transactions to" className="field min-h-11! flex-1" value={to} onFocus={() => setAll(false)} onChange={(e) => { setAll(false); setTo(e.target.value); }}>{others.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
              </label>}
              <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-small"><input type="radio" name="then" className="size-5 accent-(--color-primary)" checked={all} onChange={() => setAll(true)} />Delete {n === 1 ? "it" : `all ${n}`} too</label>
              <p className="text-caption text-text2">{all ? "They leave every total, in every month, and what repeats in it stops." : target && target.kind !== category.kind ? `${target.name} is in another group, so past totals and today's number can change.` : "Your totals stay the same."}</p>
            </>
          )}
        <p className="text-caption text-text2">This can't be undone.</p>
        {remove.error && <p role="alert" className="text-caption text-danger">Not deleted. {errorText(remove.error, "Try again.")}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn btn-outline" autoFocus disabled={remove.isPending} onClick={shut}>Cancel</button>
          <button type="submit" className="btn" disabled={n === undefined || remove.isPending}>{remove.isPending ? "Deleting…" : n && !all ? "Move & delete" : n ? "Delete everything" : "Delete"}</button>
        </div>
      </form>
    </dialog>
  );
}
