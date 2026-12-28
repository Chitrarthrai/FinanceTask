import { EVERYTHING, type QuietHours } from "@financetask/core";
import type { ApiClient } from "../client";
import { ApiError, unwrap, refused } from "../errors";
import { bodyOf, fileId, type PhoneFile } from "./files";

export interface ProfileInput {
  fullName?: string | null;
  timezone?: string;
  currency?: string;
  weekStart?: 0 | 1;
  quietHours?: QuietHours | null;
}

/** Changes only the fields given. */
export async function saveProfile(client: ApiClient, userId: string, v: ProfileInput): Promise<void> {
  const row = {
    ...(v.fullName !== undefined && { full_name: v.fullName?.trim() || null }),
    ...(v.timezone !== undefined && { timezone: v.timezone }),
    ...(v.currency !== undefined && { currency: v.currency }),
    ...(v.weekStart !== undefined && { week_start: v.weekStart }),
    ...(v.quietHours !== undefined && { quiet_hours: v.quietHours && { ...v.quietHours } }),
  };
  const res = await client.from("profiles").update(row).eq("id", userId).select("id");
  if (unwrap(res).length === 0) throw new ApiError("Profile not found", { status: 404 });
}

const photos = (client: ApiClient) => client.storage.from("avatars");

/** New file first, then the profile, then the old file: whatever fails, the profile never points at a missing photo. */
export async function saveAvatar(client: ApiClient, userId: string, old: string | null, photo: Blob | PhoneFile | null): Promise<void> {
  const path = photo && `${userId}/${fileId()}.jpg`;
  if (photo && path) {
    const { error } = await photos(client).upload(path, bodyOf(photo), { contentType: "image/jpeg" });
    if (error) throw new ApiError(error.message);
  }
  try {
    if (unwrap(await client.from("profiles").update({ avatar_url: path }).eq("id", userId).select("id")).length === 0) throw new ApiError("Profile not found", { status: 404 });
  } catch (e) {
    if (path && refused(e)) await photos(client).remove([path]); // see replaceReceipt
    throw e;
  }
  if (old) await photos(client).remove([old]); // a leftover is private, and goes with the account
}

export async function downloadAvatar(client: ApiClient, path: string): Promise<Blob> {
  const { data, error } = await photos(client).download(path);
  if (error) throw new ApiError(error.message);
  return data;
}

/** Deleting stopped before anything was asked of the server. */
export const NOT_STARTED = "not_started";
const FILES = 1000;
async function filesOf(client: ApiClient, bucket: string, userId: string): Promise<string[]> {
  const all: string[] = [];
  for (;;) {
    const { data, error } = await client.storage.from(bucket).list(userId, { limit: FILES, offset: all.length });
    if (error) throw new ApiError(error.message);
    all.push(...data.map((f) => `${userId}/${f.name}`));
    if (data.length < FILES) return all;
  }
}

async function checkPassword(client: ApiClient, password: string): Promise<void> {
  const { data, error } = await client.auth.getUser();
  if (error || !data.user.email) throw new ApiError(error?.message ?? "Not signed in", { status: 401 });
  const check = await client.auth.signInWithPassword({ email: data.user.email, password });
  if (!check.error) return;
  const wrong = check.error.code === "invalid_credentials";
  throw new ApiError(wrong ? "The current password is wrong" : check.error.message, { code: check.error.code, status: check.error.status, plain: wrong });
}

/**
 * Deletes the account and everything in it, once the password is right. The account goes first: if that fails, nothing at all is gone.
 * Returns false when some pictures couldn't be removed afterwards.
 */
export async function deleteAccount(client: ApiClient, password: string): Promise<boolean> {
  let files: { bucket: string; paths: string[] }[];
  try {
    await checkPassword(client, password);
    const { data, error } = await client.auth.getUser();
    if (error) throw new ApiError(error.message);
    files = await Promise.all(["receipts", "avatars"].map(async (bucket) => ({ bucket, paths: await filesOf(client, bucket, data.user.id) })));
  } catch (e) {
    if (e instanceof ApiError && e.code === "invalid_credentials") throw e;
    throw new ApiError(e instanceof Error ? e.message : "Couldn't start", { code: NOT_STARTED });
  }
  const res = await client.rpc("delete_own_account");
  if (res.error) throw new ApiError(res.error.message, { code: res.error.code, status: res.status });
  let clean = true;
  for (const { bucket, paths } of files) {
    for (let i = 0; i < paths.length; i += FILES) {
      try { if ((await client.storage.from(bucket).remove(paths.slice(i, i + FILES))).error) clean = false; } catch { clean = false; }
    }
  }
  return clean;
}

/** Browsers that get messages while closed. The website signs the one in use up again; one that was signed out can't. */
export async function forgetBrowsers(client: ApiClient): Promise<void> {
  const user = (await client.auth.getSession()).data.session?.user.id;
  if (user) unwrap(await client.from("push_tokens").delete().eq("user_id", user).select("token"));
}

/** Signs in with the current password first, so an unlocked screen alone can't change it. */
export async function changePassword(client: ApiClient, current: string, next: string): Promise<void> {
  await checkPassword(client, current);
  const changed = await client.auth.updateUser({ password: next });
  if (changed.error) throw new ApiError(changed.error.message, { code: changed.error.code, status: changed.error.status });
  await forgetBrowsers(client).catch(() => undefined); // the password has changed: that is what is reported
}

export async function signOutEverywhere(client: ApiClient): Promise<void> {
  await forgetBrowsers(client);
  const { error } = await client.auth.signOut({ scope: "global" });
  if (error) throw new ApiError(error.message, { code: error.code, status: error.status });
}

const PAGE = 1000; // the server returns at most this many rows per request

export type ExportTable = (typeof EVERYTHING)[number];
/** What puts the rows in a fixed order, so no page repeats or misses one. */
const ORDER: Record<ExportTable, string[]> = { transactions: ["created_at", "id"], tasks: ["created_at", "id"], notes: ["created_at", "id"], categories: ["created_at", "id"], recurring_rules: ["created_at", "id"], budget_versions: ["starts_on"], month_notes: ["month"], payee_names: ["upi_id"] };

export async function exportRows(client: ApiClient, table: ExportTable): Promise<Record<string, unknown>[]> {
  const all: Record<string, unknown>[] = [];
  for (let from = 0; ; from += PAGE) {
    let q = client.from(table).select("*");
    if (table === "transactions" || table === "tasks" || table === "notes") q = q.is("deleted_at", null);
    for (const column of ORDER[table]) q = q.order(column, { ascending: true });
    const rows = unwrap(await q.range(from, from + PAGE - 1)) as Record<string, unknown>[];
    all.push(...rows);
    if (rows.length < PAGE) return all;
  }
}
