import { Link, useLocation } from "react-router-dom";
import { useLostEntries } from "../lib/lostEntries";

/** On the other pages, for as long as an entry from the quick-add line isn't saved. Transactions offers them itself. */
export function EntriesWaiting() {
  const [lost] = useLostEntries();
  if (useLocation().pathname === "/transactions" || lost.length === 0) return null;
  return (
    <div className="sticky top-2 z-20 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-[18px] border border-danger/40 bg-[color-mix(in_srgb,var(--color-danger)_12%,var(--color-bg))] px-3.5 py-2.5 text-small">
      <span role="alert" className="wrap-anywhere min-w-[180px] flex-1">{lost.length === 1 ? `“${lost[0].entry.title}” may not be saved. It is` : `${lost.length} entries may not be saved. They are`} kept on Transactions while this page is open.</span>
      <Link className="btn btn-outline min-h-11!" to="/transactions">Go there</Link>
    </div>
  );
}
