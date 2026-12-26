import { allowRenewal, createTask, createTransaction, saveNote, type ApiClient, type Category, type Transaction } from "@financetask/api";
import { errorText } from "@financetask/core";
import type { QueryClient, QueryKey } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";
import { AppState } from "react-native";
import { dropFile, readJson, writeJson } from "./files";
import { withWaiting, type Waiting } from "./waiting";

/**
 * Works without internet: what loaded last is kept on this phone and shown at once, and what you add waits here until
 * it can be sent. The copy goes at sign-out. What waits stays for the person who wrote it, and nobody else sees it.
 */
const COPY = "last-copy.json";
const waitingFile = (user: string) => `waiting-${user}.json`;
/** How often to look for a connection while something needs one. */
const LOOK_AGAIN = 20_000;

interface Loaded { key: QueryKey; data: unknown; at: number }
interface State { user: string | null; waiting: Waiting[]; offline: boolean; sending: boolean; /** When the budget on screen was loaded. */ loadedAt: number | null }
const NOTHING: State = { user: null, waiting: [], offline: false, sending: false, loadedAt: null };

let state = NOTHING;
let app: { client: ApiClient; qc: QueryClient } | null = null;
let signedIn = false;
const listeners = new Set<() => void>();
const set = (next: Partial<State>) => { state = { ...state, ...next }; listeners.forEach((l) => l()); };
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
export const useOffline = (): State => useSyncExternalStore(subscribe, () => state);
export const isWaiting = (id: string) => state.waiting.some((w) => w.id === id);

/** As the server sent it, before what waits is added. */
const loaded = new Map<string, Loaded>();
const hash = (key: QueryKey) => JSON.stringify(key);
const KEPT = new Set(["budget", "categories", "repeats", "profile", "tasks", "notes", "transactions"]);
const keep = ([what, which]: QueryKey) => KEPT.has(what as string) && (what !== "budget" || which === "auto") && (what !== "transactions" || /^\d{4}-\d{2}$/.test(String(which)));

/** No answer came at all, or there is no sign-in to use until there is a connection. A refusal by the server is not this. */
export function noConnection(e: unknown): boolean {
  const { status, message = "", name = "" } = (e ?? {}) as { status?: number; message?: string; name?: string };
  if (/^(Not signed in|Auth session missing)/.test(message)) return !signedIn;
  return status === 0 || (!status && /network request failed|failed to fetch|abort/i.test(`${name} ${message}`));
}

/** The server has it, whatever still waits for it here. */
export const onServer = (what: "transactions" | "tasks" | "notes", id: string) => [...loaded.values()].some((l) => l.key[0] === what && Array.isArray(l.data) && (l.data as { id: string }[]).some((x) => x.id === id));

let showing = false;
function show(entry: Loaded) {
  const zone = (loaded.get(hash(["budget", "auto"]))?.data as { timezone?: string } | undefined)?.timezone ?? "Asia/Kolkata";
  const sent = new Set([...loaded.values()].flatMap((l) => (l.key[0] === "transactions" && Array.isArray(l.data) ? (l.data as Transaction[]).map((t) => t.id) : [])));
  const categories = (loaded.get(hash(["categories"]))?.data ?? []) as Category[];
  const data = withWaiting(entry.key, entry.data, { waiting: state.waiting, categories, zone, now: new Date(), sent });
  if (data === app!.qc.getQueryData(entry.key)) return;
  showing = true;
  try { app!.qc.setQueryData(entry.key, data, { updatedAt: entry.at }); } finally { showing = false; }
}
const showAll = () => { for (const entry of loaded.values()) show(entry); };

let saving: ReturnType<typeof setTimeout> | undefined;
function saveCopy() {
  clearTimeout(saving);
  saving = setTimeout(() => {
    if (!signedIn || !state.user) return;
    try { writeJson(COPY, { user: state.user, entries: [...loaded.values()].filter((l) => keep(l.key)) }); } catch { /* no room: there is simply no copy */ }
  }, 1000);
}

/** Throws when it can't be written down: then it must not look saved. */
function setWaiting(waiting: Waiting[]) {
  if (!state.user) throw new Error("You're not signed in.");
  if (waiting.length === 0) dropFile(waitingFile(state.user)); else writeJson(waitingFile(state.user), waiting);
  set({ waiting });
}

type New = Waiting extends infer W ? (W extends Waiting ? Omit<W, "at" | "error"> : never) : never;
export function putAside(w: New): void {
  const was = state.waiting.find((x) => x.id === w.id);
  const item = { ...w, at: was?.at ?? new Date().toISOString() } as Waiting;
  setWaiting(was ? state.waiting.map((x) => (x === was ? item : x)) : [...state.waiting, item]);
  showAll();
}

export function takeBack(id: string): Waiting | undefined {
  const was = state.waiting.find((w) => w.id === id);
  if (was) { setWaiting(state.waiting.filter((w) => w !== was)); showAll(); }
  return was;
}

/** For a deleted account: there is nobody left to send it for. */
export function forgetWaiting(): void { if (state.user) setWaiting([]); }

/** Changes the status of a task that still waits. Once it has been sent this does nothing, and the list shows the server's. */
export function finishWaiting(id: string, status: "todo" | "in_progress" | "done" | "not_done"): void {
  const w = state.waiting.find((x) => x.id === id);
  if (w?.kind === "task") putAside({ kind: "task", id, input: { ...w.input, status } });
}

/** Saves now, or puts it aside when there is no connection. Says which. */
export async function saveOrWait(w: New, save: () => Promise<unknown>): Promise<"saved" | "waiting"> {
  if (isWaiting(w.id)) { putAside(w); void send(); return "waiting"; }
  try { await save(); return "saved"; } catch (e) {
    if (!noConnection(e)) throw e;
    set({ offline: true });
    putAside(w);
    return "waiting";
  }
}

async function sendOne(client: ApiClient, user: string, w: Waiting): Promise<void> {
  if (w.kind === "transaction") await createTransaction(client, { ...w.input, id: w.id }, w.source);
  else if (w.kind === "task") await createTask(client, user, w.id, w.input);
  else await saveNote(client, user, w.input);
}

/** Sends what waits, oldest first. What the server refuses stays, with the reason, and doesn't hold up the rest. */
export async function send(): Promise<void> {
  const user = state.user;
  if (!app || !user || !signedIn || state.sending || state.waiting.length === 0) return;
  set({ sending: true });
  let sent = 0;
  try {
    for (const w of [...state.waiting]) {
      if (state.user !== user) break;
      try { await sendOne(app.client, user, w); } catch (e) {
        if (noConnection(e)) { set({ offline: true }); break; }
        if (state.user === user && state.waiting.includes(w)) setWaiting(state.waiting.map((x) => (x === w ? { ...w, error: errorText(e, "The server didn't accept it.") } : x)));
        continue;
      }
      sent++;
      // Changed while it was on its way: that version is sent next time.
      if (state.user === user && state.waiting.includes(w)) setWaiting(state.waiting.filter((x) => x !== w));
    }
  } catch { /* the phone couldn't write its list: what waits is sent again, which can't make a second copy */ } finally { set({ sending: false }); }
  if (sent > 0) for (const key of ["transactions", "budget", "tasks", "notes", "alerts"]) void app.qc.invalidateQueries({ queryKey: [key] });
}

/** Looks for a connection: renews the sign-in, sends what waits, and loads the latest. */
export async function tryAgain(): Promise<void> {
  if (!app) return;
  allowRenewal(app.client);
  try { await app.client.auth.getSession(); } catch { /* still none */ }
  await send();
  if (state.offline) await app.qc.refetchQueries({ type: "active" });
}

/** Call once, before the first screen: it puts the last copy on it. */
export function startOffline(client: ApiClient, qc: QueryClient): () => void {
  app = { client, qc };
  const copy = readJson<{ user: string; entries: Loaded[] }>(COPY);
  const enter = (user: string) => set({ ...NOTHING, user, waiting: readJson<Waiting[]>(waitingFile(user)) ?? [] });
  const leave = () => { clearTimeout(saving); loaded.clear(); dropFile(COPY); set(NOTHING); };
  if (copy) {
    enter(copy.user);
    for (const entry of copy.entries) loaded.set(hash(entry.key), entry);
    set({ loadedAt: loaded.get(hash(["budget", "auto"]))?.at ?? null });
    showAll();
  }

  const { data } = client.auth.onAuthStateChange((event, session) => {
    const user = session?.user.id ?? null;
    signedIn = user !== null;
    if (event === "SIGNED_OUT") return leave();
    // No session but no sign-out either: it couldn't be renewed without a connection.
    if (user === null) return void (state.user && set({ offline: true }));
    if (state.user !== user) { if (state.user) { leave(); qc.clear(); } enter(user); }
    // Not inside this callback: the client is still busy with the sign-in.
    setTimeout(() => void send(), 0);
  });
  const unsubscribe = qc.getQueryCache().subscribe((e) => {
    if (e.type !== "updated") return;
    if (e.action.type === "error") { if (noConnection(e.action.error)) set({ offline: true }); return; }
    if (e.action.type !== "success" || !signedIn || showing) return;
    const { queryKey: key, state: { data: fresh, dataUpdatedAt } } = e.query;
    if (e.action.manual) {
      // A note or category that was just saved is put on screen without loading the list again.
      const had = loaded.get(hash(key));
      if (!had || (key[0] !== "notes" && key[0] !== "categories")) return;
      const before = had.data as { id: string }[];
      loaded.set(hash(key), { ...had, data: (fresh as { id: string }[]).flatMap((x) => (isWaiting(x.id) ? before.filter((y) => y.id === x.id) : [x])) });
      return saveCopy();
    }
    const entry = { key, data: fresh, at: dataUpdatedAt };
    const back = state.offline;
    if (back) set({ offline: false });
    if (KEPT.has(key[0] as string)) {
      loaded.set(hash(key), entry);
      if (key[0] === "budget" && key[1] === "auto") set({ loadedAt: dataUpdatedAt });
      // The budget depends on the categories, and on which entries the server has.
      if (state.waiting.length > 0 && (key[0] === "categories" || key[0] === "transactions")) showAll(); else show(entry);
      saveCopy();
    }
    if (back) void send();
  });
  const timer = setInterval(() => { if (AppState.currentState === "active" && (state.offline || state.waiting.some((w) => !w.error))) void tryAgain(); }, LOOK_AGAIN);
  const active = AppState.addEventListener("change", (s) => {
    if (s !== "active") return;
    showAll(); // a new day, even without a connection
    if (state.offline || state.waiting.length > 0) void tryAgain();
  });
  return () => { clearInterval(timer); clearTimeout(saving); active.remove(); unsubscribe(); data.subscription.unsubscribe(); loaded.clear(); state = NOTHING; signedIn = false; app = null; };
}
