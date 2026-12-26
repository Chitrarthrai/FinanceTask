import type { ApiClient, BudgetData } from "@financetask/api";
import { budgetOn, clock, planTimeline, shortDate, toLocalDate, type LocalDate } from "@financetask/core";
import type { QueryClient, QueryKey } from "@tanstack/react-query";
import { untilClosed } from "./keepSignedIn";
import { clearNoteDrafts } from "./noteDrafts";
import { clearSetup } from "./setupDraft";

/**
 * This month's money, kept in this browser so it can still be shown when the server can't be reached.
 * Only this month, never the email address, and gone at sign-out or when someone else signs in.
 */
const KEY = "financetask.lastCopy";
interface Entry { key: QueryKey; data: unknown; at: number }
interface Copy { user: string; month: string; timezone: string; entries: Entry[]; /** Set for the shared demo only: a real account's name isn't kept. */ demo?: Demo }
export interface Demo { name: string | null }

let user: string | null = null;
let opened = Date.now();

/** Whose sign-in this browser holds. supabase-js removes it at sign-out, but keeps one that it can't renew offline. */
export function storedUser(): string | null {
  const key = Object.keys(localStorage).find((k) => /^sb-.*-auth-token$/.test(k));
  try { return (JSON.parse((key && localStorage.getItem(key)) ?? "null") as { user?: { id?: string } } | null)?.user?.id ?? null; } catch { return null; }
}

const read = (): Copy | null => { try { return JSON.parse(localStorage.getItem(KEY) ?? "null") as Copy | null; } catch { return null; } };
const drop = () => localStorage.removeItem(KEY);
const today = (timezone: string): LocalDate => toLocalDate(new Date(), timezone);
const usable = () => {
  const copy = read();
  return copy && copy.user === (user ?? storedUser()) && copy.month === today(copy.timezone).slice(0, 7) ? copy : null;
};
const isKept = (key: QueryKey, month: string) => (key[0] === "budget" && key[1] === "auto") || key[0] === "categories" || key[0] === "repeats" || (key[0] === "transactions" && key[1] === month);

function save(qc: QueryClient) {
  const budget = qc.getQueryData<BudgetData>(["budget", "auto"]);
  if (!user || !budget || untilClosed()) return;
  const month = today(budget.timezone).slice(0, 7);
  const profile = qc.getQueryData<{ isDemo: boolean; fullName: string | null }>(["profile"]);
  const demo = profile ? (profile.isDemo ? { name: profile.fullName } : undefined) : usable()?.demo;
  // What couldn't be fetched this time stays as it was.
  const entries = new Map((usable()?.entries ?? []).map((e) => [JSON.stringify(e.key), e]));
  for (const q of qc.getQueryCache().getAll()) {
    if (q.state.data === undefined || !isKept(q.queryKey, month)) continue;
    // A row still being saved isn't something that loaded.
    const data = q.queryKey[0] === "transactions" ? (q.state.data as { id: string }[]).filter((t) => !t.id.startsWith("temp-")) : q.state.data;
    entries.set(JSON.stringify(q.queryKey), { key: q.queryKey, data, at: q.state.dataUpdatedAt });
  }
  try { localStorage.setItem(KEY, JSON.stringify({ user, month, timezone: budget.timezone, entries: [...entries.values()], demo } satisfies Copy)); } catch { /* full or blocked: there is simply no copy */ }
}

/** Keeps the copy up to date while someone is signed in. Call once, before the app starts. */
export function followSession(client: ApiClient, qc: QueryClient): () => void {
  user = null;
  opened = Date.now();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const { data } = client.auth.onAuthStateChange((event, session) => {
    user = session?.user.id ?? null;
    const copy = read();
    const owner = user ?? storedUser();
    const old = copy && copy.month !== today(copy.timezone).slice(0, 7);
    // Without a session but with a stored sign-in, it only couldn't be renewed.
    if (event === "SIGNED_OUT" || owner === null || old || (copy && copy.user !== owner)) { clearTimeout(timer); drop(); }
    if (event === "SIGNED_OUT" || owner === null) { clearSetup(); clearNoteDrafts(); }
  });
  const unsubscribe = qc.getQueryCache().subscribe((e) => {
    if (e.type !== "updated" || e.action.type !== "success" || e.action.manual) return;
    clearTimeout(timer);
    timer = setTimeout(() => save(qc), 500);
  });
  return () => { clearTimeout(timer); unsubscribe(); data.subscription.unsubscribe(); };
}

/** The stored sign-in is the shared demo's. Known at once, so its banner doesn't push the page down later. */
export function demoSignedIn(): boolean {
  const demo = import.meta.env.VITE_DEMO_EMAIL as string | undefined;
  const key = Object.keys(localStorage).find((k) => /^sb-.*-auth-token$/.test(k));
  try { return Boolean(demo) && (JSON.parse((key && localStorage.getItem(key)) ?? "null") as { user?: { email?: string } } | null)?.user?.email?.toLowerCase() === demo!.toLowerCase(); } catch { return false; }
}

/** The demo this browser is signed in to, as far as the copy knows: before the profile has loaded, or without internet. */
export const keptDemo = (): Demo | null => usable()?.demo ?? null;

/** When the copy was loaded, "9:41 PM" or "9:41 PM on 21 Dec". Null when there is none to show. */
export function copyTime(): string | null {
  const copy = usable();
  const at = copy?.entries.find((e) => e.key[0] === "budget")?.at;
  return copy && at ? loadedAt(at, copy.timezone) : null;
}

/** A time for "what loaded at …", with the day when it wasn't today. */
export function loadedAt(at: number, timezone: string): string {
  const day = toLocalDate(new Date(at), timezone);
  return `${clock(new Date(at).toISOString(), timezone)}${day === today(timezone) ? "" : ` on ${shortDate(day)}`}`;
}

/** True for data that was already old when this page opened, so it came from the copy. */
export const isCopy = (at: number | undefined) => Boolean(at && at < opened);

/** Puts the copy on screen until the server answers. */
export function showCopy(qc: QueryClient): boolean {
  const copy = usable();
  if (!copy) return false;
  for (const { key, data, at } of copy.entries) {
    if (qc.getQueryData(key) !== undefined) continue;
    let shown = data;
    if (key[0] === "budget") {
      // Yesterday's copy must not say what was left yesterday.
      const b = data as BudgetData, day = today(copy.timezone);
      shown = { ...b, ...budgetOn(b.plan, b.spends, day), today: day, timeline: planTimeline(b.plan, b.spends, day) };
    }
    qc.setQueryData(key, shown, { updatedAt: at });
  }
  return true;
}
