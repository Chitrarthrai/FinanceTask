import { signOut, useApiClient, useProfile } from "@financetask/api";
import { errorText } from "@financetask/core";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { Icon } from "./Icon";

/** Leaves the demo on this device only, and opens the form for a new account. */
function CreateAccount() {
  const client = useApiClient();
  const navigate = useNavigate();
  const [state, setState] = useState<{ busy: boolean; error?: string }>({ busy: false });
  const start = async () => {
    setState({ busy: true });
    try {
      await signOut(client);
      navigate("/login?signup=1", { replace: true });
    } catch (e) {
      setState({ busy: false, error: errorText(e, "Try again.") });
    }
  };
  return (
    <>
      <button type="button" className="btn min-h-11!" disabled={state.busy} onClick={() => void start()}>{state.busy ? "Leaving the demo…" : "Create free account"}</button>
      {state.error && <span role="alert" className="basis-full text-caption text-danger">Couldn't leave the demo. {state.error}</span>}
    </>
  );
}

/** Says whose numbers these are. Shows nothing on a real account. */
export function DemoBanner() {
  const p = useProfile().data;
  if (!p?.isDemo) return null;
  const name = p.fullName?.trim().split(/\s+/)[0];
  return (
    <div role="note" aria-label="Demo account" className="flex flex-wrap items-center gap-3 rounded-[18px] border border-warning/40 bg-warning/15 px-3.5 py-3">
      <span className="tag h-6 bg-warning! text-bg!">Demo</span>
      <span className="min-w-[180px] flex-1 text-small">You're exploring sample data{name && ` for “${name}”`}. Change what you like: every visitor shares it, and it resets tonight.</span>
      <CreateAccount />
    </div>
  );
}

const CARD = 340; // the card's width: it opens towards the side that has room

/** A button for something that is off in the demo. Pressing it says why. */
export function OffInDemo({ what, why, children, className = "" }: { what: string; why: string; children: ReactNode; className?: string }) {
  const [open, setOpen] = useState(false);
  const [toRight, setToRight] = useState(false);
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const close = () => { setOpen(false); button.current?.focus(); };
  useEffect(() => {
    if (!open) return;
    card.current?.focus();
    const outside = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);
  return (
    <div ref={box} className="relative" onKeyDown={(e) => { if (open && e.key === "Escape") { e.stopPropagation(); close(); } }} onBlur={(e) => { if (open && e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}>
      <button ref={button} type="button" className={`btn btn-outline min-h-11! text-text2! ${className}`} aria-haspopup="dialog" aria-expanded={open} onClick={(e) => { setToRight(e.currentTarget.getBoundingClientRect().right < CARD + 16); setOpen(!open); }}><Icon name="lock" size={16} />{children}</button>
      {open && (
        <div ref={card} tabIndex={-1} role="dialog" aria-labelledby={`${id}-t`} aria-describedby={`${id}-d`} className={`glass-overlay absolute ${toRight ? "left-0" : "right-0"} top-[calc(100%+8px)] z-20 flex w-[min(340px,calc(100vw-32px))] flex-col gap-2.5 rounded-[22px]! p-[18px] text-left outline-none`}>
          <b id={`${id}-t`} className="flex items-center gap-2.5 text-small font-semibold"><span className="text-warning"><Icon name="lock" /></span>{what} is off in the demo</b>
          <span id={`${id}-d`} className="text-small text-text2">{why}</span>
          <div className="flex flex-wrap gap-2"><CreateAccount /><button type="button" className="btn btn-text" onClick={close}>Keep exploring</button></div>
        </div>
      )}
    </div>
  );
}
