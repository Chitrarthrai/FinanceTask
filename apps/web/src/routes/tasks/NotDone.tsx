import type { Task } from "@financetask/api";
import { addDays, dueParts, errorText, nextOccurrence, toDue, weekdayDate, type LocalDate } from "@financetask/core";
import { DateField } from "../../ui/DateField";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { when, type Zone } from "./parts";

const REASONS = ["No time", "Blocked", "Changed plans", "Other"];

/** Asks why, and offers another day. Nothing is changed until it is saved. */
export function NotDone({ task, zone, pending, error, onSave, onClose }: { task: Task; zone: Zone; pending: boolean; error: Error | null; onSave: (reason: string, newDue: string | null) => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { dialog.current?.showModal(); }, []);
  const { date: due, time } = dueParts(task.dueAt, zone.timeZone);
  const tomorrow = addDays(zone.today, 1);
  const [reason, setReason] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [again, setAgain] = useState(true);
  const [date, setDate] = useState<LocalDate>(due && due > zone.today ? addDays(due, 1) : tomorrow);
  const [tried, setTried] = useState(false);
  const [n, setN] = useState(0);
  const [half, setHalf] = useState(false); // the date is only partly typed
  const repeats = task.repeat !== "none";
  const moving = again && !repeats;
  const missing = !reason ? "Pick a reason." : reason === "Other" && !note.trim() ? "Say what the reason was." : moving && (half || !date) ? "Pick a day." : moving && date < zone.today ? "Pick today or a later day." : null;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (missing || pending) return;
    const text = note.trim();
    onSave(reason === "Other" ? text : text ? `${reason}: ${text}` : reason!, moving ? toDue(date, time, zone.timeZone) : null);
  };
  return (
    <dialog ref={dialog} aria-labelledby="not-done" className="viewer glass-overlay max-w-[460px]" onCancel={(e) => { e.preventDefault(); if (!pending) onClose(); }}>
      <form onSubmit={submit} noValidate className="flex flex-col gap-3.5">
        <h2 id="not-done" className="font-display text-h2 font-semibold">Why wasn't it done?</h2>
        <p className="wrap-anywhere text-small text-text2">“{task.title}”{task.dueAt ? ` ${due < zone.today ? "was" : "is"} due ${when({ ...task, status: "todo" }, zone).replace(/^Overdue · /, "").replace(/^Today/, "today")}` : ""}. A reason is needed.</p>
        <fieldset className="grid grid-cols-2 gap-2.5">
          <legend className="sr-only">Reason</legend>
          {REASONS.map((r) => <label key={r} className={`chip min-h-12! justify-center rounded-2xl!`}><input type="radio" name="reason" className="sr-only" checked={reason === r} onChange={() => setReason(r)} />{r}</label>)}
        </fieldset>
        <label className="label">{reason === "Other" ? "What happened?" : "Note (optional)"}<input className="field" autoComplete="off" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} /></label>
        {repeats ? <p className="text-small text-text2">It repeats {task.repeat}. The next one, {weekdayDate(nextOccurrence({ frequency: task.repeat as "daily", anchorDate: task.seriesAnchor ?? (due as LocalDate) }, (due as LocalDate) >= zone.today ? (due as LocalDate) : addDays(zone.today, -1)))}, is added by itself.</p> : (
          <div className="flex flex-wrap items-center gap-2.5">
            <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-small"><input type="checkbox" className="size-5 accent-(--color-primary)" checked={again} onChange={(e) => setAgain(e.target.checked)} />Try again on</label>
            <button type="button" className="chip" disabled={!again} aria-pressed={again && date === tomorrow} onClick={() => { setHalf(false); setN(n + 1); setDate(tomorrow); }}>Tomorrow</button>
            <DateField key={n} hideLabel label="New date" className="w-auto! min-h-11!" disabled={!again} min={zone.today} value={date} onChange={setDate} onWrong={setHalf} />
          </div>
        )}
        {tried && missing && <p role="alert" className="text-caption text-danger">{missing}</p>}
        {error && <p role="alert" className="text-caption text-danger">Not saved. {errorText(error, "Try again.")}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className="btn btn-outline" disabled={pending} onClick={onClose}>Cancel</button>
          <button type="submit" className="btn" disabled={pending}>{pending ? "Saving…" : moving ? "Save & reschedule" : "Save"}</button>
        </div>
      </form>
    </dialog>
  );
}
