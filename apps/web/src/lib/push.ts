import { savePushBrowser, sendTestPush, type ApiClient } from "@financetask/api";
import { untilClosed } from "./keepSignedIn";
import { permission } from "./notices";

/** Public by design. The private half is a secret of the `push` server function. */
const KEY = "BLBoKb7gLh1OVRmFp-5g8elFnDxzyUgzJxWxQIaTTaBml6UEDp4WOZZ-WApfEQ7nARsYmBPBUkZtWBrbvNT0ZbA";
const bytes = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const worker = async () => (await navigator.serviceWorker?.getRegistration())?.pushManager;

const subscribe = (push: PushManager) => push.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(KEY) });

/** True when this browser can be reached while FinanceTask is closed. Asks for nothing: only once notifications are allowed. */
export async function startPush(client: ApiClient): Promise<boolean> {
  if (permission() !== "granted") return false;
  // The sign-in ends with this browser window, so nothing of the account may come up here afterwards.
  if (untilClosed()) { await stopPush(); return false; }
  try {
    const push = await worker();
    if (!push) return false;
    const fresh = () => subscribe(push);
    const s = (await push.getSubscription()) ?? (await fresh());
    if (await savePushBrowser(client, s.toJSON())) return true;
    // Someone else signed in here before. A new address, so that theirs stops.
    await s.unsubscribe();
    return await savePushBrowser(client, (await fresh()).toJSON());
  } catch { return false; /* reminders still come while the page is open */ }
}

/** A real message to this browser in about ten seconds, so there is time to close the page. */
export async function testPush(client: ApiClient): Promise<void> {
  if (untilClosed()) throw new Error("“Keep me signed in” is off in this browser, so nothing comes once it is closed.");
  const push = await worker();
  if (!push) throw new Error("This browser can't be reached when the page is closed.");
  await sendTestPush(client, ((await push.getSubscription()) ?? (await subscribe(push))).toJSON());
}

/** After signing out nothing of the account may come up here. The address stops working, and the server drops it. */
export async function stopPush(): Promise<void> {
  try { await (await (await worker())?.getSubscription())?.unsubscribe(); } catch { /* there was none */ }
}
