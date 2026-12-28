import type { ApiClient } from "../client";
import type { Tables } from "../database.types";
import { ApiError, unwrap } from "../errors";

export interface NoteInput { id: string; title: string; body: string; pinned: boolean; taskId: string | null }
export interface Note extends NoteInput { updatedAt: string }

const toNote = (r: Tables<"notes">): Note => ({ id: r.id, title: r.title, body: r.body, pinned: r.is_pinned, taskId: r.task_id, updatedAt: r.updated_at });

/** Pinned first, then the one edited last. */
export const sortNotes = (notes: Note[]): Note[] => [...notes].sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt.localeCompare(a.updatedAt));

export async function listNotes(client: ApiClient): Promise<Note[]> {
  return sortNotes(unwrap(await client.from("notes").select("*").is("deleted_at", null).order("updated_at", { ascending: false })).map(toNote));
}

/** What the server has of a note, also when it was deleted; null when it doesn't know it. */
export async function noteOnServer(client: ApiClient, id: string): Promise<{ note: Note; deleted: boolean } | null> {
  const row = unwrap(await client.from("notes").select("*").eq("id", id))[0];
  return row ? { note: toNote(row), deleted: row.deleted_at !== null } : null;
}

/** The page chooses the `id`, so saving a new note twice can never make two. */
export async function saveNote(client: ApiClient, userId: string, n: NoteInput): Promise<Note> {
  return toNote(unwrap(await client.from("notes").upsert({ id: n.id, user_id: userId, title: n.title.trim(), body: n.body, is_pinned: n.pinned, task_id: n.taskId }).select("*"))[0]);
}

export async function setNoteDeleted(client: ApiClient, id: string, deleted: boolean): Promise<void> {
  const res = await client.from("notes").update({ deleted_at: deleted ? new Date().toISOString() : null }).eq("id", id).select("id");
  if (unwrap(res).length === 0) throw new ApiError("Note not found", { code: "PGRST116", status: 404 });
}
