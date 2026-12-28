import type { ApiClient } from "../client";
import { ApiError, unwrap, refused } from "../errors";
import type { Transaction } from "../mappers";
import { bodyOf, fileId, type PhoneFile } from "./files";

export const RECEIPT_TYPES = ["image/jpeg", "image/png", "image/webp", "image/heic", "application/pdf"];
export const RECEIPT_MAX_BYTES = 5 * 1024 * 1024;

const bucket = (client: ApiClient) => client.storage.from("receipts");

/** Why this file can't be a receipt, or null when it can. */
export function receiptProblem(file: File | PhoneFile): string | null {
  if (!RECEIPT_TYPES.includes(file.type)) return "Use a photo (JPG, PNG, WebP, HEIC) or a PDF";
  return file.size > RECEIPT_MAX_BYTES ? "The receipt is over 5 MB" : null;
}

/** Uploads to the user's own folder and returns the stored path. */
export async function uploadReceipt(client: ApiClient, userId: string, file: File | PhoneFile): Promise<string> {
  const problem = receiptProblem(file);
  if (problem) throw new ApiError(problem);
  const path = `${userId}/${fileId()}.${file.type.split("/")[1]}`;
  const { error } = await bucket(client).upload(path, bodyOf(file), { contentType: file.type });
  if (error) throw new ApiError(error.message);
  return path;
}

/**
 * New file first, then the row, then the old file: whatever fails, the row never points at a missing file.
 * Returns false when everything worked except deleting the old file.
 */
export async function replaceReceipt(client: ApiClient, userId: string, tx: Pick<Transaction, "id" | "receiptPath">, file: File | PhoneFile | null, signal?: AbortSignal): Promise<boolean> {
  const path = file && (await uploadReceipt(client, userId, file));
  try {
    if (signal?.aborted) throw new ApiError("Cancelled", { code: "cancelled" });
    const res = await client.from("transactions").update({ receipt_path: path }).eq("id", tx.id).select("id");
    if (unwrap(res).length === 0) throw new ApiError("Transaction not found", { code: "PGRST116", status: 404 });
  } catch (e) {
    // Nothing points at it. When only the answer got lost the row may, so then the file stays.
    if (path && refused(e)) await bucket(client).remove([path]);
    throw e;
  }
  if (!tx.receiptPath) return true;
  const { error } = await bucket(client).remove([tx.receiptPath]);
  return !error;
}

export async function downloadReceipt(client: ApiClient, path: string): Promise<Blob> {
  const { data, error } = await bucket(client).download(path);
  if (error) throw new ApiError(error.message);
  return data;
}
