import { useMonthNote, useSaveMonthNote } from "@financetask/api";
import { errorText, monthTitle } from "@financetask/core";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { useLeaveWarning } from "../../lib/useLeaveWarning";

const PAUSE = 800;

/** A note kept with a month's report. It saves by itself; what couldn't be saved is still there when you come back. */
export function MonthNote({ month }: { month: string }) {
  const note = useMonthNote(month);
  const kept = useQueryClient().getQueryData<string>(["note-draft", month]);
  if (kept === undefined && note.data === undefined) return (
    <Frame>{note.isError ? <p className="text-small text-text2">Couldn't load your note. <button type="button" className="link" onClick={() => void note.refetch()}>Try again</button></p> : <span role="status" className="skeleton h-24"><span className="sr-only">Loading your note</span></span>}</Frame>
  );
  return <Editor key={month} month={month} start={kept ?? note.data ?? ""} unsaved={kept !== undefined} />;
}

const Frame = ({ children }: { children: React.ReactNode }) => <section aria-label="Notes" className="glass flex flex-col gap-2.5 p-5">{children}</section>;

function Editor({ month, start, unsaved }: { month: string; start: string; unsaved: boolean }) {
  const qc = useQueryClient();
  const { mutateAsync } = useSaveMonthNote();
  const [text, setText] = useState(start);
  const [state, setState] = useState<{ at: "idle" | "waiting" | "saved" | "failed"; why?: string }>({ at: unsaved ? "failed" : "idle" });
  const draft = useRef<string | null>(unsaved ? start : null);
  const busy = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const save = useCallback(async () => {
    clearTimeout(timer.current);
    if (busy.current) return;
    busy.current = true;
    try {
      while (draft.current !== null) {
        const body = draft.current;
        await mutateAsync({ month, body });
        // Typed on meanwhile: that is saved next.
        if (draft.current === body) { draft.current = null; qc.removeQueries({ queryKey: ["note-draft", month] }); }
      }
      setState({ at: "saved" });
    } catch (e) { setState({ at: "failed", why: errorText(e, "Try again.") }); } finally { busy.current = false; }
  }, [month, mutateAsync, qc]);
  useEffect(() => () => { clearTimeout(timer.current); if (draft.current !== null) void save(); }, [save]);
  useLeaveWarning(state.at === "waiting" || state.at === "failed");

  const type = (v: string) => {
    setText(v);
    draft.current = v;
    qc.setQueryDefaults(["note-draft"], { gcTime: Infinity });
    qc.setQueryData(["note-draft", month], v);
    setState({ at: "waiting" });
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void save(), PAUSE);
  };
  return (
    <Frame>
      <div className="flex min-h-6 items-center justify-between gap-2">
        <h2 className="font-semibold">Notes</h2>
        <span role="status" className={`text-caption ${state.at === "saved" ? "text-success" : "text-text2"}`}>{state.at === "waiting" ? "Saving…" : state.at === "saved" ? "✓ Saved" : state.at === "idle" ? "Saves as you type" : ""}</span>
      </div>
      <textarea aria-label={`Notes for ${monthTitle(month)}`} className="field min-h-28 text-[16px] lg:text-small" maxLength={5000} placeholder="What made this month different?" value={text} onChange={(e) => type(e.target.value)} />
      {state.at === "failed" && <p role="alert" className="text-caption text-danger">Not saved. {state.why} <button type="button" className="link text-caption!" onClick={() => { setState({ at: "waiting" }); void save(); }}>Try again</button></p>}
      <p className="text-caption text-text2">It is printed on the PDF too.</p>
    </Frame>
  );
}
