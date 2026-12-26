import { useMonthNote, useSaveMonthNote } from "@financetask/api";
import { monthTitle } from "@financetask/core";
import { useCallback, type ReactNode } from "react";
import { storedUser } from "../../lib/lastCopy";
import { keepMonthDraft, monthDrafts } from "../../lib/noteDrafts";
import { useAutosave } from "../../lib/useAutosave";
import { useLeaveWarning } from "../../lib/useLeaveWarning";

/** A note kept with a month's report. It saves by itself; what couldn't be saved is still there when you come back. */
export function MonthNote({ month }: { month: string }) {
  const note = useMonthNote(month);
  const kept = monthDrafts(storedUser())[month] as string | undefined;
  if (kept === undefined && note.data === undefined) return (
    <Frame>{note.isError ? <p className="text-small text-text2">Couldn't load your note. <button type="button" className="link" onClick={() => void note.refetch()}>Try again</button></p> : <span role="status" className="skeleton h-24"><span className="sr-only">Loading your note</span></span>}</Frame>
  );
  return <Editor key={month} month={month} start={note.data ?? ""} kept={kept} />;
}

const Frame = ({ children }: { children: ReactNode }) => <section aria-label="Notes" className="glass flex flex-col gap-2.5 p-5">{children}</section>;

function Editor({ month, start, kept }: { month: string; start: string; kept: string | undefined }) {
  const { mutateAsync } = useSaveMonthNote();
  const save = useCallback((body: string) => mutateAsync({ month, body }), [mutateAsync, month]);
  const remember = useCallback((body: string | undefined) => keepMonthDraft(storedUser(), month, body), [month]);
  const { value, state, change, retry } = useAutosave({ start, kept, save, remember });
  useLeaveWarning(state.at === "waiting" || state.at === "failed");
  return (
    <Frame>
      <div className="flex min-h-6 items-center justify-between gap-2">
        <h2 className="font-semibold">Notes</h2>
        <span role="status" className={`text-caption ${state.at === "saved" ? "text-success" : "text-text2"}`}>{{ waiting: "Saving…", saved: "✓ Saved", idle: "Saves as you type", failed: "" }[state.at]}</span>
      </div>
      <textarea aria-label={`Notes for ${monthTitle(month)}`} className="field min-h-28 text-[16px] lg:text-small" maxLength={5000} placeholder="What made this month different?" value={value} onChange={(e) => change(e.target.value)} />
      {state.at === "failed" && <p role="alert" className="text-caption text-danger">Not saved. {state.why} <button type="button" className="link text-caption!" onClick={retry}>Try again</button></p>}
      <p className="text-caption text-text2">It is printed on the PDF too.</p>
    </Frame>
  );
}
