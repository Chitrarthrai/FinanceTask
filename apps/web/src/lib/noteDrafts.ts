import type { NoteInput } from "@financetask/api";

/** Text of notes that isn't saved yet, kept in this browser until it is, or until sign-out. */
const KEY = "financetask.notes";
interface Kept { user: string; notes: Record<string, NoteInput> }
const read = (): Kept | null => { try { return JSON.parse(localStorage.getItem(KEY) ?? "null") as Kept | null; } catch { return null; } };

export const noteDrafts = (user: string | null): Record<string, NoteInput> => { const k = read(); return k && k.user === user ? k.notes : {}; };
export const hasNoteDrafts = () => Object.keys(read()?.notes ?? {}).length > 0;
export const clearNoteDrafts = () => localStorage.removeItem(KEY);
export function keepNoteDraft(user: string | null, id: string, n: NoteInput | undefined): void {
  if (!user) return;
  const notes = { ...noteDrafts(user) };
  if (n) notes[id] = n; else delete notes[id];
  if (Object.keys(notes).length === 0) return clearNoteDrafts();
  try { localStorage.setItem(KEY, JSON.stringify({ user, notes } satisfies Kept)); } catch { /* full or blocked: it lasts as long as the page */ }
}
