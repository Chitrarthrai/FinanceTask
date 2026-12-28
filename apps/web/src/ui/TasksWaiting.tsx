import { useTaskEdits } from "../lib/taskEdits";

/** On every page, for as long as a task or a change to one couldn't be saved. */
export function TasksWaiting() {
  const { adding, failed, flush, discard } = useTaskEdits();
  const lost = adding.filter((a) => a.failed);
  if (!failed && lost.length === 0) return null;
  return (
    <div className="sticky top-2 z-20 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-[18px] border border-danger/40 bg-[color-mix(in_srgb,var(--color-danger)_12%,var(--color-bg))] px-3.5 py-2.5 text-small">
      <span role="alert" className="wrap-anywhere min-w-[180px] flex-1">{lost.length === 1 ? `“${lost[0].input.title.trim()}” isn't on your list yet. ` : lost.length > 1 ? `${lost.length} new tasks aren't on your list yet. ` : ""}{failed && "Some task changes aren't saved yet. "}{lost.length === 1 && !failed ? "It is" : "They are"} kept here while this page is open.</span>
      <button type="button" className="btn btn-outline min-h-11!" onClick={flush}>Save again</button>
      <button type="button" className="btn btn-text" onClick={discard}>Discard</button>
    </div>
  );
}
