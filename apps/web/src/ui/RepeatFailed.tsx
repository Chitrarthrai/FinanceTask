import { useSetRepeat, type Transaction } from "@financetask/api";
import { errorText, formatMoney, nearDate, nextOccurrence, type CurrencyCode, type Frequency, type LocalDate, type TransactionInput } from "@financetask/core";
import { Icon } from "./Icon";

export interface FailedRepeat { tx: Transaction; input: TransactionInput; date: LocalDate; every: Frequency }

/** The expense went in but its repeat didn't: two separate facts, and only the second can be retried. */
export function RepeatFailed({ failed, today, currency, onDone }: { failed: FailedRepeat; today: LocalDate; currency: CurrencyCode; onDone: () => void }) {
  const repeat = useSetRepeat();
  const { tx, input, date, every } = failed;
  const next = nextOccurrence({ frequency: every, anchorDate: date }, today);
  return (
    <section className="flex flex-col gap-3.5" aria-labelledby="repeat-failed">
      <h2 id="repeat-failed" className="font-semibold">{tx.title} · <span className="amt">{formatMoney(tx.amount, currency)}</span></h2>
      <div className="overflow-hidden rounded-[18px] border border-danger/50 text-small" role="alert">
        <p className="flex gap-3 bg-success/15 px-4 py-3"><span className="mt-0.5 text-success"><Icon name="check" /></span><span><b className="block font-semibold">{input.type === "income" ? "Income" : "Expense"} saved</b><span className="text-caption text-text2">It's in the list. Don't add it again.</span></span></p>
        <p className="flex gap-3 border-t border-danger/50 bg-danger/15 px-4 py-3"><span className="mt-0.5 text-danger"><Icon name="close" /></span><span><b className="block font-semibold">{every === "yearly" ? "Yearly" : "Monthly"} repeat didn't start</b><span className="text-caption text-text2">{repeat.isError ? `${errorText(repeat.error, "Try again").replace(/\.$/, "")}. ` : ""}Nothing will be added on {nearDate(next, today)} unless you try again.</span></span></p>
      </div>
      <div className="flex gap-2">
        <button type="button" className="btn flex-1" disabled={repeat.isPending} onClick={() => repeat.mutate({ tx, input, date, today, every }, { onSuccess: onDone })}><Icon name="repeat" size={18} />{repeat.isPending ? "Starting…" : "Start the repeat"}</button>
        <button type="button" className="btn btn-outline" disabled={repeat.isPending} onClick={onDone}>Keep it one-off</button>
      </div>
    </section>
  );
}
