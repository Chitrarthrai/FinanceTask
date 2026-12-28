import { useEffect, useRef, useState } from "react";
import { Icon } from "./Icon";

const SECONDS = 6;

/** Six seconds to take a delete back. The clock stops while the pointer or focus is on it, or while it is working. */
export function UndoToast({ title, amount, detail, pending, failed, onUndo, onEnd }: { title: string; amount?: string; detail: string; pending: boolean; failed: boolean; onUndo: () => void; onEnd: () => void }) {
  const [left, setLeft] = useState(SECONDS);
  const held = useRef(false);
  const end = useRef(onEnd);
  useEffect(() => { end.current = onEnd; });
  const stopped = pending || failed;
  useEffect(() => {
    if (stopped) return;
    const timer = setInterval(() => { if (!held.current) setLeft((s) => s - 1); }, 1000);
    return () => clearInterval(timer);
  }, [stopped]);
  useEffect(() => { if (left <= 0) end.current(); }, [left]);

  const hold = (on: boolean) => () => { held.current = on; };
  return (
    <div onMouseEnter={hold(true)} onMouseLeave={hold(false)} onFocus={hold(true)} onBlur={hold(false)} className="undo glass-overlay fixed inset-x-4 bottom-24 z-20 mx-auto max-w-[600px] overflow-hidden rounded-[22px]! lg:bottom-8">
      <div className="flex items-center gap-3.5 py-3 pl-4 pr-3">
        <span className="num grid size-7 flex-none place-items-center rounded-full border-[3px] border-primary text-[11px] font-bold" aria-hidden="true">{Math.max(0, left)}</span>
        <span role="status" className="flex min-w-0 flex-1 flex-col">{failed ? <b className="truncate text-small font-semibold">Couldn't undo it</b> : <b className="flex gap-1 text-small font-semibold"><span className="truncate">{title}</span>{amount && <>·<span className="amt flex-none">{amount}</span></>}</b>}<span className="amt text-caption text-text2">{failed ? "It may be undone only in part. Try again, or check the list." : detail}</span></span>
        <button type="button" className="btn min-h-11!" disabled={pending} onClick={onUndo}>{failed ? "Try again" : "Undo"}<kbd className="kbd h-[22px]! border-current! px-1.5! text-current! max-lg:hidden" aria-hidden="true">Z</kbd></button>
        {failed && <button type="button" className="round" aria-label="Dismiss" onClick={onEnd}><Icon name="close" /></button>}
      </div>
      {!stopped && <span className="block h-[3px] bg-(--track)" aria-hidden="true"><span className="undo-left block h-full bg-primary" /></span>}
    </div>
  );
}
