import { allowRenewal, useApiClient } from "@financetask/api";
import { errorText } from "@financetask/core";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";
import { copyTime, showCopy } from "../lib/lastCopy";
import { useOnline } from "../lib/useOnline";
import { Icon } from "./Icon";

const SLOW = 8000;
const BARS = [["46%", "28%"], ["38%", "22%"], ["52%", "30%"], ["30%", "20%"], ["44%", "26%"], ["36%", "24%"]];

/** Grey shapes where the rows will be, so nothing jumps. After 8 seconds it says that it is slow. */
export function LoadingRows({ what, rows = 6, className = "glass p-[18px]" }: { what: string; rows?: number; className?: string }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => { const timer = setTimeout(() => setSlow(true), SLOW); return () => clearTimeout(timer); }, []);
  return (
    <div role="status" className={`flex flex-col gap-3.5 ${className}`}>
      <span className="sr-only">Loading {what}</span>
      {BARS.slice(0, rows).map(([a, b]) => (
        <div key={a} className="flex min-h-11 items-center gap-3" aria-hidden="true">
          <span className="skeleton size-7 flex-none rounded-full!" />
          <span className="flex flex-1 flex-col gap-1.5"><span className="skeleton h-3" style={{ width: a }} /><span className="skeleton h-2.5" style={{ width: b }} /></span>
          <span className="skeleton h-3.5 w-[72px]" />
        </div>
      ))}
      {slow && <span className="text-caption text-text2">This is taking longer than usual. Your connection may be slow.</span>}
    </div>
  );
}

/** Trying again has to ask the server, also when the sign-in couldn't be renewed a moment ago. */
function useRetry(onRetry: () => void) {
  const client = useApiClient();
  return () => { allowRenewal(client); onRetry(); };
}

export function LoadFailed({ what, error, onRetry, copy, className = "glass p-[22px] lg:p-9" }: { what: string; error: unknown; onRetry: () => void; /** Offer the copy kept on this device, if there is one. */ copy?: boolean; className?: string }) {
  const time = copy ? copyTime() : null;
  const online = useOnline();
  const retry = useRetry(onRetry);
  return (
    <div role="alert" className={`flex flex-col items-start gap-3 ${className}`}>
      <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="var(--color-danger)" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true"><path d="M3 3l18 18M17.5 17.5H7a5 5 0 0 1-1-9.9M10 5.2A6 6 0 0 1 18 9a4 4 0 0 1 3 6.5" /></svg>
      <h2 className="font-display text-[22px] font-semibold">Couldn't load {what}</h2>
      <p className="max-w-[520px] text-small text-text2">{online ? `Your data is safe, it just couldn't be reached. ${errorText(error, "Check your connection and try again.")}` : "You're offline. Your data is safe, and loads again once you're connected."}</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn" onClick={retry}>Try again</button>
        {time && <ShowCopy time={time} />}
      </div>
    </div>
  );
}

function ShowCopy({ time }: { time: string }) {
  const qc = useQueryClient();
  return <button type="button" className="btn btn-outline" onClick={() => showCopy(qc)}>Show what loaded at {time}</button>;
}

/** Rows from earlier are still on screen, but the latest ones didn't arrive. */
export const Stale = ({ time, onRetry }: { time: string | null; onRetry: () => void }) => {
  const retry = useRetry(onRetry);
  return (
  <div role="status" className="glass flex flex-wrap items-center gap-x-3 px-4 py-1.5 text-small">
    <span className="text-warning"><Icon name="warn" size={18} /></span>
    <span className="flex-1">Couldn't refresh. This is what loaded {time ? `at ${time}` : "earlier"}.</span>
    <button type="button" className="btn btn-text" onClick={retry}>Try again</button>
  </div>
  );
};

/** Nothing here yet: an empty orbit, and the way to fill it. */
export function Empty({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <div className="glass flex flex-col items-center gap-3 p-[22px] text-center lg:p-9">
      <svg width="180" height="110" viewBox="0 0 180 110" aria-hidden="true">
        <g fill="none" stroke="var(--color-borderStrong)" strokeDasharray="3 5"><ellipse cx="90" cy="58" rx="84" ry="30" /><ellipse cx="90" cy="58" rx="56" ry="20" /></g>
        <circle cx="90" cy="54" r="20" fill="var(--pill)" stroke="var(--color-primary)" />
        <circle cx="156" cy="40" r="5" fill="none" stroke="var(--color-primary)" strokeDasharray="2 3" />
      </svg>
      <h2 className="font-display text-[22px] font-semibold">{title}</h2>
      <p className="max-w-[440px] text-small text-text2">{children}</p>
      {action}
    </div>
  );
}
