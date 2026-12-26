import { useBudget, useCardSaver, useNoteAction, type Card, type NoteAction } from "@financetask/api";
import { errorText } from "@financetask/core";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Icon } from "./Icon";
import { ProposalCard } from "./ProposalCard";

const ACTIONS: [NoteAction, string][] = [["summarise", "Summarise"], ["improve", "Improve writing"], ["tasks", "Find tasks"]];

/** AI for one note. It shows what it made; the note changes only when that is asked for. */
export function NoteHelp({ body, onReplace }: { body: string; onReplace: (body: string) => void }) {
  const ask = useNoteAction(), b = useBudget().data, navigate = useNavigate();
  const [cards, setCards] = useState<Card[]>([]);
  const [from, setFrom] = useState(""); // the text it worked on
  const [before, setBefore] = useState<string | null>(null);
  const saver = useCardSaver((id, next) => setCards((list) => list.map((c) => (c.id === id ? { ...c, ...next } : c))));
  const run = (what: NoteAction) => { setBefore(null); setFrom(body); ask.mutate({ what, text: body }, { onSuccess: (r) => setCards(r.cards) }); };
  const use = (next: string) => { setBefore(body); onReplace(next); ask.reset(); };
  const r = ask.data, changed = body !== from;
  return (
    <div className="flex flex-col gap-3 border-t border-border pt-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="flex items-center gap-1.5 text-[13px] font-medium text-text2"><span className="text-(--past)"><Icon name="ai" size={16} /></span>AI</span>
        {ACTIONS.map(([what, label]) => <button key={what} type="button" className="chip" disabled={ask.isPending || !body.trim()} onClick={() => run(what)}>{ask.isPending && ask.variables?.what === what ? "Working…" : label}</button>)}
        <span className="text-caption text-text2">Sends this note to Google Gemini.</span>
      </div>
      {ask.isError && <p role="alert" className="text-[13px] text-danger">{errorText(ask.error, "Try again.")}</p>}
      {before !== null && <p role="status" className="flex items-center gap-2 text-small">The note was changed.<button type="button" className="btn btn-text" onClick={() => { onReplace(before); setBefore(null); }}>Undo</button></p>}
      {r && r.what !== "tasks" && (
        <section aria-label={r.what === "improve" ? "Improved text" : "Summary"} className="flex flex-col gap-3 rounded-[20px] border border-(--past) bg-(--past-bg) p-4">
          <p className="font-mono text-[12px] font-bold uppercase text-(--past)">{r.what === "improve" ? "Improved text" : "Summary"} · not in your note yet</p>
          <p className="wrap-anywhere whitespace-pre-line text-small">{r.text}</p>
          {r.what === "improve" && changed && <p className="text-caption text-warning">You changed the note since. Using this text drops those changes; Undo brings them back.</p>}
          <div className="flex flex-wrap gap-2"><button type="button" className="btn" disabled={(r.what === "summarise" ? `${r.text}\n\n${body}` : r.text).length > 20000} onClick={() => use(r.what === "improve" ? r.text : `${r.text}\n\n${body}`)}>{r.what === "improve" ? "Use this text" : "Put it at the top"}</button><button type="button" className="btn btn-text" onClick={() => ask.reset()}>Close</button></div>
        </section>
      )}
      {r?.what === "tasks" && (cards.length === 0 ? <p role="status" className="text-small text-text2">No tasks found in this note.</p> : b && cards.map((c) => (
        <ProposalCard key={c.id} card={c} b={b} onConfirm={() => void saver.confirm(c)} onUndo={() => void saver.undo(c)} onEdit={() => void navigate("/tasks", { state: { newTask: { title: c.ready.input.title, date: c.ready.date ?? undefined } } })} />
      )))}
    </div>
  );
}
