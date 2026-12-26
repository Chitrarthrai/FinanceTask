import { monthTitle } from "@financetask/core";
import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { quoted } from "../lib/format";
import { storedUser } from "../lib/lastCopy";
import { useNoteDrafts } from "../lib/noteDrafts";

/** On every page but its own, while a note couldn't be saved. A save that is only on its way gets a few seconds first. */
export function NotesWaiting() {
  const { notes, months } = useNoteDrafts(storedUser());
  const { pathname, search } = useLocation();
  const at = new URLSearchParams(search);
  const here = pathname === "/reports" && at.get("view") !== "yearly" ? at.get("month") ?? new Date().toISOString().slice(0, 7) : null;
  const waiting = [
    ...Object.keys(months).filter((m) => m !== here).map((m) => ({ to: `/reports?month=${m}`, name: `Your note for ${monthTitle(m)}` })),
    ...(pathname === "/notes" ? [] : Object.values(notes).map((n) => ({ to: `/notes?note=${n.id}`, name: `Your note ${quoted(n.title.trim() || n.body.trim().split("\n")[0] || "Untitled")}` }))),
  ];
  const some = waiting.length > 0;
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (!some) return;
    const t = setTimeout(() => setLate(true), 4000);
    return () => { clearTimeout(t); setLate(false); };
  }, [some]);
  if (!late || !some) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-[18px] border border-danger/40 bg-danger/10 px-3.5 py-2.5 text-small">
      <span role="alert" className="wrap-anywhere min-w-[180px] flex-1">{waiting.length === 1 ? `${waiting[0].name} isn't saved yet.` : `${waiting.length} notes aren't saved yet.`} The text is kept in this browser until it is, or until you sign out.</span>
      <Link className="btn btn-outline min-h-11!" to={waiting[0].to}>Open {waiting.length === 1 ? "it" : "the first"}</Link>
    </div>
  );
}
