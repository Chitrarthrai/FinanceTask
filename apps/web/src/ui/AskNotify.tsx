import { useApiClient, useProfile } from "@financetask/api";
import { useEffect, useState } from "react";
import { askPermission, permission } from "../lib/notices";
import { startPush, testPush } from "../lib/push";

const KEY = "financetask.askedNotify";
const asked = () => { try { return localStorage.getItem(KEY) !== null; } catch { return true; } };

/** Offered once, where a reminder is set, never on the first visit. In Settings (`always`) the button stays. */
export function AskNotify({ always }: { always?: boolean }) {
  const [state, setState] = useState(permission);
  const client = useApiClient(), demo = useProfile().data?.isDemo;
  const [closed, setClosed] = useState(false);
  useEffect(() => { if (state === "granted" && demo === false) void startPush(client).then(setClosed); }, [state, demo, client]);
  const [dropped, setDropped] = useState(() => !always && asked());
  if (state === "unsupported") return always ? <p className="text-caption text-text2">This browser can't show notifications. Reminders still come up while FinanceTask is open.</p> : null;
  if (state === "denied") return <p className="text-caption text-text2">Notifications are off for FinanceTask in this browser. Reminders still come up while it is open and in view. To change it, open the site settings from the icon beside the address.</p>;
  if (state === "granted") return always ? <div className="flex flex-col items-start gap-2"><p className="text-caption text-success">{closed ? "✓ This browser shows reminders and budget alerts, also when FinanceTask is closed. The browser itself has to be running. A snooze only counts while FinanceTask is open." : `✓ This browser shows reminders and budget alerts while FinanceTask is open in another tab or behind another window.${demo ? " With your own account they also come when it is closed. The demo is shared by everyone, so here you can only send yourself a test." : ""}`}</p><TestPush /></div> : null;
  if (dropped) return null;
  const done = () => { try { localStorage.setItem(KEY, "1"); } catch { /* asks again next time */ } setDropped(!always); };
  return (
    <div className="flex flex-col gap-2 rounded-[18px] border border-borderStrong p-3.5" role="group" aria-label="Browser notifications">
      <b className="text-small font-semibold">See reminders when you are not on this page?</b>
      <p className="text-caption text-text2">Your browser will ask if FinanceTask may send notifications. They come while {demo ? "FinanceTask is open, even in another tab" : "your browser is running, also when FinanceTask is closed if the browser supports it"}. Only task reminders and budget alerts, nothing else.</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn min-h-11!" onClick={() => void askPermission().then((p) => { setState(p); done(); })}>Allow notifications</button>
        {!always && <button type="button" className="btn btn-text" onClick={done}>Not now</button>}
      </div>
    </div>
  );
}

function TestPush() {
  const client = useApiClient();
  const [said, setSaid] = useState<"" | "busy" | "sent" | "failed">("");
  const send = () => { setSaid("busy"); testPush(client).then(() => setSaid("sent"), () => setSaid("failed")); };
  return (
    <>
      <button type="button" className="btn min-h-11!" disabled={said === "busy"} onClick={send}>Send a test notification</button>
      <p role="status" className="text-caption text-text2">{said === "busy" ? "Setting up this browser. The first time can take half a minute." : said === "sent" ? "On its way. Close this tab now, but keep the browser running: it comes in about 10 seconds." : said === "failed" ? "The test couldn't be sent. This browser may block messages from closed pages, or there is no connection." : ""}</p>
    </>
  );
}
