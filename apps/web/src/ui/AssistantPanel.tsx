import { useAssistant, useBudget, useProfile, type Card, type Scan } from "@financetask/api";
import { monthName } from "@financetask/core";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { Icon } from "./Icon";
import { ProposalCard } from "./ProposalCard";

const TYPES = ["image/jpeg", "image/png", "image/webp", "application/pdf"], MAX = 5 * 1024 * 1024;
const toBase64 = (file: File) => new Promise<string>((done, fail) => { const r = new FileReader(); r.onload = () => done(String(r.result).split(",")[1] ?? ""); r.onerror = () => fail(r.error); r.readAsDataURL(file); });

export function AssistantPanel({ open, first, onClose }: { open: boolean; first: { text: string; n: number } | null; onClose: () => void }) {
  const a = useAssistant(), b = useBudget().data, demo = useProfile().data?.isDemo;
  const navigate = useNavigate();
  const dialog = useRef<HTMLDialogElement>(null), input = useRef<HTMLTextAreaElement>(null), end = useRef<HTMLDivElement>(null), file = useRef<HTMLInputElement>(null);
  const [text, setText] = useState("");
  const [wrong, setWrong] = useState<string | null>(null);

  useEffect(() => {
    const d = dialog.current;
    if (open && !d?.open) { d?.showModal(); input.current?.focus(); }
    if (!open && d?.open) d.close();
  }, [open]);
  // Words from the command bar wait in the box: sending them is a tap of its own.
  const [taken, setTaken] = useState(0);
  if (first && first.n !== taken) { setTaken(first.n); setText(first.text); }
  useEffect(() => { end.current?.scrollIntoView?.({ block: "nearest" }); }, [a.messages.length, a.pending, a.problem]);

  const send = (say: string) => { if (!say.trim() || a.pending || a.limit || !a.known) return; setWrong(null); setText(""); void a.send(say); };
  const onSubmit = (e: FormEvent) => { e.preventDefault(); send(text); };
  const pick = async (f: File) => {
    setWrong(!TYPES.includes(f.type) ? "Use a photo (JPG, PNG, WebP) or a PDF." : f.size > MAX ? "The file is over 5 MB." : null);
    if (!TYPES.includes(f.type) || f.size > MAX) return;
    try { const scan: Scan = { name: f.name, type: f.type, data: await toBase64(f), file: f }; void a.scan(scan); } catch { setWrong("Couldn't open that file."); }
  };
  const edit = (c: Card) => {
    a.change(c.id, { at: "undone", note: "Opened in the form." });
    onClose();
    if (c.ready.kind === "task") void navigate("/tasks", { state: { newTask: { title: c.ready.input.title, date: c.ready.date ?? undefined } } });
    else void navigate("/transactions", { state: { draft: { amount: c.ready.input.amount, title: c.ready.input.title, date: c.ready.date } } });
  };
  const month = b ? monthName(b.today.slice(0, 7)) : "this month";
  const examples = ["How much can I spend this weekend?", `What did I spend most on in ${month}?`, "Add 250 for Zomato lunch today", "Remind me to pay rent on the 1st"];
  const left = a.usage && `${a.usage.used} of ${a.usage.allowed} ${demo ? "demo requests " : ""}today`;

  return (
    <dialog ref={dialog} aria-label="Assistant" className="panel glass-overlay assistant" onCancel={(e) => { e.preventDefault(); onClose(); }} onClose={onClose} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <header className="flex items-center gap-3">
        <span className="grid size-10 flex-none place-items-center rounded-[13px] bg-(--pill) text-(--past)" aria-hidden="true"><Icon name="ai" /></span>
        <div className="min-w-0 flex-1"><h2 className="font-semibold">Assistant</h2><p className="text-caption text-text2">{left ?? "Proposes, never saves without you"}</p></div>
        {a.messages.length > 0 && <button type="button" className="btn btn-text min-h-11!" disabled={a.pending} onClick={a.clear}>Clear</button>}
        <button type="button" className="round -mr-2" aria-label="Close" onClick={onClose}><Icon name="close" /></button>
      </header>
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto py-1" role="log" aria-label="Conversation">
        {a.messages.length === 0 && !a.pending && !a.problem && (
          <div className="flex flex-col gap-3">
            <p className="font-display text-[22px] font-semibold">Ask about your money, or tell me what to add.</p>
            <p className="text-small text-text2">I can read {month}'s totals and propose transactions or tasks. You confirm each one.</p>
            {examples.map((x) => <button key={x} type="button" className="flex min-h-12 cursor-pointer items-center justify-between gap-3 rounded-[16px] border border-borderStrong px-4 text-left text-small font-semibold disabled:opacity-60" disabled={a.limit || !a.known} onClick={() => send(x)}>{x}<Icon name="next" size={18} /></button>)}
          </div>
        )}
        {a.messages.map((m) => (
          <div key={m.id} className="flex flex-col gap-2.5">
            <p className={`wrap-anywhere max-w-[88%] whitespace-pre-line px-3.5 py-2.5 text-small ${m.role === "user" ? "self-end rounded-[18px_18px_4px_18px] bg-primary text-primaryOn" : "amt self-start rounded-[18px_18px_18px_4px] border border-border bg-(--track)"}`}><span className="sr-only">{m.role === "user" ? "You: " : "Assistant: "}</span>{m.text}</p>
            {b && m.cards.map((c) => <ProposalCard key={c.id} card={c} b={b} onConfirm={() => void a.confirm(c)} onUndo={() => void a.undo(c)} onEdit={() => edit(c)} />)}
          </div>
        ))}
        {a.pending && <p role="status" className="self-start rounded-[18px] border border-border px-3.5 py-2.5 text-small font-semibold">Thinking…</p>}
        {a.problem && !a.limit && (
          <div role="alert" className="flex flex-col gap-1 rounded-[18px] border border-danger/50 bg-danger/10 p-3.5 text-small">
            <b>The assistant couldn't answer</b><span className="text-text2">{a.problem}</span>
            {a.failed && <button type="button" className="btn btn-outline mt-1 self-start" onClick={() => void (a.failed!.scan ? a.scan(a.failed!.scan) : a.send(a.failed!.text))}>Try again</button>}
          </div>
        )}
        {a.limit && <div role="alert" className="rounded-[18px] border border-warning/50 bg-warning/10 p-3.5 text-small"><b className="text-warning">{a.usage ? `${a.usage.allowed} of ${a.usage.allowed} requests used today` : "No requests left today"}</b><p className="text-text2">It starts again at midnight.{demo ? " All visitors of the demo share these. With your own account you get your own." : ""}</p></div>}
        <div ref={end} />
      </div>
      <form onSubmit={onSubmit} className="flex flex-col gap-2">
        {wrong && <p role="alert" className="text-[13px] text-danger">{wrong}</p>}
        <div className="flex items-end gap-2">
          <input ref={file} type="file" className="sr-only" tabIndex={-1} aria-label="Receipt to read" accept={TYPES.join(",")} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void pick(f); }} />
          <button type="button" className="round flex-none border border-borderStrong" aria-label="Scan a receipt" disabled={a.pending || a.limit || !a.known} onClick={() => file.current?.click()}><Icon name="receipt" /></button>
          <textarea ref={input} rows={1} aria-label="Your question" maxLength={1000} disabled={a.limit} placeholder={a.limit ? "Limit reached · back at midnight" : "Ask, or add something…"} className="field field-sizing-content max-h-32 min-w-0 flex-1 resize-none" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(text); } }} />
          <button type="submit" className="btn w-12 flex-none px-0!" aria-label="Send" disabled={!text.trim() || a.pending || a.limit || !a.known}><Icon name="next" /></button>
        </div>
        <p className="text-caption text-text2">Your question, this month's summary and any receipt you scan are sent to Google Gemini to answer. It can be wrong.</p>
      </form>
    </dialog>
  );
}
