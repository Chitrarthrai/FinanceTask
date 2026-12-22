import type { ApiClient } from "../client";
import { ApiError, unwrap } from "../errors";

export interface ProfileInput {
  fullName: string | null;
  timezone: string;
  currency: string;
}

export async function saveProfile(client: ApiClient, userId: string, v: ProfileInput): Promise<void> {
  const res = await client
    .from("profiles")
    .update({ full_name: v.fullName?.trim() || null, timezone: v.timezone, currency: v.currency })
    .eq("id", userId)
    .select("id");
  if (unwrap(res).length === 0) throw new ApiError("Profile not found", { status: 404 });
}

/** Signs in with the current password first, so an unlocked screen alone can't change it. */
export async function changePassword(client: ApiClient, current: string, next: string): Promise<void> {
  const { data, error } = await client.auth.getUser();
  if (error || !data.user.email) throw new ApiError(error?.message ?? "Not signed in", { status: 401 });
  const check = await client.auth.signInWithPassword({ email: data.user.email, password: current });
  if (check.error) {
    const wrong = check.error.code === "invalid_credentials";
    throw new ApiError(wrong ? "The current password is wrong" : check.error.message, { code: check.error.code, status: check.error.status });
  }
  const changed = await client.auth.updateUser({ password: next });
  if (changed.error) throw new ApiError(changed.error.message, { code: changed.error.code, status: changed.error.status });
}

export async function signOutEverywhere(client: ApiClient): Promise<void> {
  const { error } = await client.auth.signOut({ scope: "global" });
  if (error) throw new ApiError(error.message, { code: error.code, status: error.status });
}

const PAGE = 1000; // the server returns at most this many rows per request

export async function exportRows(client: ApiClient, table: "transactions" | "tasks" | "notes"): Promise<Record<string, unknown>[]> {
  const all: Record<string, unknown>[] = [];
  for (let from = 0; ; from += PAGE) {
    const res = await client.from(table).select("*").is("deleted_at", null).order("created_at", { ascending: true }).order("id", { ascending: true }).range(from, from + PAGE - 1);
    const rows = unwrap(res) as Record<string, unknown>[];
    all.push(...rows);
    if (rows.length < PAGE) return all;
  }
}

export const RECEIPT_TYPES = ["image/jpeg", "image/png", "image/webp", "image/heic", "application/pdf"];
export const RECEIPT_MAX_BYTES = 5 * 1024 * 1024;

/** Uploads to the user's own folder and returns the stored path. */
export async function uploadReceipt(client: ApiClient, userId: string, file: File): Promise<string> {
  if (!RECEIPT_TYPES.includes(file.type)) throw new ApiError("Use a photo (JPG, PNG, WebP, HEIC) or a PDF");
  if (file.size > RECEIPT_MAX_BYTES) throw new ApiError("The receipt is over 5 MB");
  const path = `${userId}/${crypto.randomUUID()}.${file.type.split("/")[1]}`;
  const { error } = await client.storage.from("receipts").upload(path, file, { contentType: file.type });
  if (error) throw new ApiError(error.message);
  return path;
}

/** A link that works for one minute. */
export async function receiptUrl(client: ApiClient, path: string): Promise<string> {
  const { data, error } = await client.storage.from("receipts").createSignedUrl(path, 60);
  if (error) throw new ApiError(error.message);
  return data.signedUrl;
}
