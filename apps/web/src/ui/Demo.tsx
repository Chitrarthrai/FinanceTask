import { signOut, useApiClient, useProfile } from "@financetask/api";
import { errorText } from "@financetask/core";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { useBudgetDraft } from "../lib/budgetDraft";
import { demoSignedIn, keptDemo, storedUser, type Demo } from "../lib/lastCopy";
import { leaveForAccount } from "../lib/leaving";
import { anyUnsaved } from "../lib/useLeaveWarning";
import { useRowDrafts } from "../lib/rowDrafts";
import { Icon } from "./Icon";

/** The demo's owner when this is the demo, also before the profile has loaded and without internet. */
export function useDemo(): Demo | null {
  const p = useProfile().data;
  const [kept] = useState(() => keptDemo() ?? (demoSignedIn() ? { name: null } : null));
  return p ? (p.isDemo ? { name: p.fullName } : null) : kept;
}

/** Leaves the demo on this device only, and opens the form for a new account. */
function CreateAccount() {
  const client = useApiClient();
  const navigate = useNavigate();
  const [budget] = useBudgetDraft();
  const [rows] = useRowDrafts();
  const [state, setState] = useState<{ busy?: boolean; asking?: boolean; error?: string }>({});
  const start = async () => {
    setState({ busy: true });
    leaveForAccount(true);
    try {
      await signOut(client);
      navigate("/login?signup=1", { replace: true });
    } catch (e) {
      // Usually this page is gone by now: see leaving.ts.
      if (storedUser() !== null) leaveForAccount(false);
      setState({ error: errorText(e, "Try again.") });
    }
  };
  // The way back comes first, where the first button was: a double press must not lose anything.
  if (state.asking) return (
    <>
      <span role="alert" className="basis-full text-small">Your unsaved changes will be lost.</span>
      <button type="button" className="btn min-h-11!" onClick={() => setState({})}>Keep editing</button>
      <button type="button" className="btn btn-outline min-h-11!" onClick={() => void start()}>Leave without saving</button>
    </>
  );
  return (
    <>
      <button type="button" className="btn min-h-11!" disabled={state.busy} onClick={() => (budget || Object.keys(rows).length > 0 || anyUnsaved() ? setState({ asking: true }) : void start())}>{state.busy ? "Leaving the demo…" : "Create free account"}</button>
      {state.error && <span role="alert" className="basis-full text-caption text-danger">Couldn't leave the demo. {state.error}</span>}
    </>
  );
}

/** Says whose numbers these are. Shows nothing on a real account. */
export function DemoBanner() {
  const demo = useDemo();
  if (!demo) return null;
  const name = demo.name?.trim().split(/\s+/)[0];
  return (
    <div role="note" aria-label="Demo account" className="flex flex-wrap items-center gap-3 rounded-[18px] border border-warning/40 bg-warning/15 px-3.5 py-3">
      <span className="tag h-6 bg-warning! text-bg!">Demo</span>
      <span className="wrap-anywhere min-w-[180px] flex-1 text-small">You're exploring sample data{name && ` for “${name}”`}. Change what you like: every visitor shares it, and it resets tonight.</span>
      <CreateAccount />
    </div>
  );
}

const CARD = 340, EDGE = 16;

/** The card's left side, from its button: under the button's right end, but always inside the page and off the side menu. */
function place(button: HTMLElement): number {
  const at = button.getBoundingClientRect(), page = document.documentElement.clientWidth, main = button.closest("main");
  const width = Math.min(CARD, page - 2 * EDGE);
  const from = main ? main.getBoundingClientRect().left + (parseFloat(getComputedStyle(main).paddingLeft) || 0) : EDGE;
  return Math.max(from, Math.min(at.right, page - EDGE) - width) - at.left;
}

/** A button for something that is off in the demo. Pressing it says why. */
export function OffInDemo({ what, why, children, className = "" }: { what: string; why: string; children: ReactNode; className?: string }) {
  const [open, setOpen] = useState(false);
  const [left, setLeft] = useState(0);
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
    const again = () => { if (button.current) setLeft(place(button.current)); };
    window.addEventListener("resize", again);
    return () => { document.removeEventListener("pointerdown", outside); window.removeEventListener("resize", again); };
  }, [open]);
  return (
    <div ref={box} className="relative" onKeyDown={(e) => { if (open && e.key === "Escape") { e.stopPropagation(); close(); } }} onBlur={(e) => { if (open && e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}>
      <button ref={button} type="button" className={`btn btn-outline min-h-11! text-text2! ${className}`} aria-haspopup="dialog" aria-expanded={open} onClick={(e) => { setLeft(place(e.currentTarget)); setOpen(!open); }}><Icon name="lock" size={16} />{children}</button>
      {open && (
        <div ref={card} tabIndex={-1} role="dialog" aria-labelledby={`${id}-t`} aria-describedby={`${id}-d`} style={{ left }} className="glass-overlay absolute top-[calc(100%+8px)] z-20 flex w-[min(340px,calc(100vw-32px))] flex-col gap-2.5 rounded-[22px]! p-[18px] text-left outline-none">
          <b id={`${id}-t`} className="flex items-center gap-2.5 text-small font-semibold"><span className="text-warning"><Icon name="lock" /></span>{what} is off in the demo</b>
          <span id={`${id}-d`} className="text-small text-text2">{why}</span>
          <div className="flex flex-wrap gap-2"><CreateAccount /><button type="button" className="btn btn-text" onClick={close}>Keep exploring</button></div>
        </div>
      )}
    </div>
  );
}
