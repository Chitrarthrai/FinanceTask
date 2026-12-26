import type { NoteInput } from "@financetask/api";
import { useSyncExternalStore } from "react";

/** Text of notes that isn't saved yet, kept in this browser until it is, or until sign-out. */
const KEY = "financetask.notes";
/** `months`: the notes of monthly reports, by month. */
interface Kept { user: string; notes: Record<string, NoteInput>; months?: Record<string, string> }
const listeners = new Set<() => void>();
/** What couldn't be stored, because storage is full or blocked, lasts as long as the page. */
let unstored: string | null = null;
const raw = () => unstored ?? localStorage.getItem(KEY);
const parse = (s: string | null): Kept | null => { try { return JSON.parse(s ?? "null") as Kept | null; } catch { return null; } };
const told = () => { for (const l of listeners) l(); };
const mine = (user: string | null): Kept | null => { const k = parse(raw()); return k && k.user === user ? k : null; };

export const noteDrafts = (user: string | null): Record<string, NoteInput> => mine(user)?.notes ?? {};
export const monthDrafts = (user: string | null): Record<string, string> => mine(user)?.months ?? {};
export const hasNoteDrafts = () => { const k = parse(raw()); return Object.keys(k?.notes ?? {}).length + Object.keys(k?.months ?? {}).length > 0; };
export function clearNoteDrafts(): void { unstored = null; localStorage.removeItem(KEY); told(); }

function write(user: string | null, change: (k: { notes: Record<string, NoteInput>; months: Record<string, string> }) => void): void {
  if (!user) return;
  const next = { notes: { ...noteDrafts(user) }, months: { ...monthDrafts(user) } };
  change(next);
  if (Object.keys(next.notes).length + Object.keys(next.months).length === 0) return clearNoteDrafts();
  const text = JSON.stringify({ user, ...next } satisfies Kept);
  try { localStorage.setItem(KEY, text); unstored = null; } catch { unstored = text; }
  told();
}
export const keepNoteDraft = (user: string | null, id: string, n: NoteInput | undefined) => write(user, (k) => { if (n) k.notes[id] = n; else delete k.notes[id]; });
export const keepMonthDraft = (user: string | null, month: string, body: string | undefined) => write(user, (k) => { if (body !== undefined) k.months[month] = body; else delete k.months[month]; });

const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
/** Everything not saved yet, as it changes. */
export function useNoteDrafts(user: string | null): { notes: Record<string, NoteInput>; months: Record<string, string> } {
  const k = parse(useSyncExternalStore(subscribe, raw));
  return k && k.user === user ? { notes: k.notes, months: k.months ?? {} } : { notes: {}, months: {} };
}
