import { useState } from "react";
import { askPermission, permission } from "../lib/notices";

const KEY = "financetask.askedNotify";
const asked = () => { try { return localStorage.getItem(KEY) !== null; } catch { return true; } };

/** Offered once, where a reminder is set, never on the first visit. In Settings (`always`) the button stays. */
export function AskNotify({ always }: { always?: boolean }) {
  const [state, setState] = useState(permission);
  const [dropped, setDropped] = useState(() => !always && asked());
  if (state === "unsupported") return always ? <p className="text-caption text-text2">This browser can't show notifications. Reminders still come up while FinanceTask is open.</p> : null;
  if (state === "denied") return <p className="text-caption text-text2">Notifications are off for FinanceTask in this browser. Reminders still come up while it is open and in view. To change it, open the site settings from the icon beside the address.</p>;
  if (state === "granted") return always ? <p className="text-caption text-success">✓ This browser shows reminders and budget alerts while FinanceTask is open in another tab or behind another window.</p> : null;
  if (dropped) return null;
  const done = () => { try { localStorage.setItem(KEY, "1"); } catch { /* asks again next time */ } setDropped(!always); };
  return (
    <div className="flex flex-col gap-2 rounded-[18px] border border-borderStrong p-3.5" role="group" aria-label="Browser notifications">
      <b className="text-small font-semibold">See reminders behind other windows too?</b>
      <p className="text-caption text-text2">Your browser will ask if FinanceTask may send notifications. They come while FinanceTask is open, even in another tab. If it's closed, they wait in the bell. Only task reminders and budget alerts, nothing else.</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn min-h-11!" onClick={() => void askPermission().then((p) => { setState(p); done(); })}>Allow notifications</button>
        {!always && <button type="button" className="btn btn-text" onClick={done}>Not now</button>}
      </div>
    </div>
  );
}
