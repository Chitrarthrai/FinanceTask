import { toLocalDate, type Proposal } from "@financetask/core";
import type { ApiClient } from "../client";
import { ApiError, unwrap } from "../errors";

export interface AiAnswer { text: string; proposals: Proposal[]; used: number; allowed: number }
export type NoteAction = "summarise" | "improve" | "tasks";
export type AiRequest = { today: string } & (
  | { action: "chat"; facts: string; messages: { role: "user" | "assistant"; text: string }[] }
  | { action: "note"; what: NoteAction; text: string }
  | { action: "receipt"; file: { type: string; data: string }; categories: string[] }
);
export const AI_LIMIT = "limit";

/** Asks the server function, the only place that knows the AI key. */
export async function askAi(client: ApiClient, body: AiRequest): Promise<AiAnswer> {
  const { data, error } = await client.functions.invoke<AiAnswer>("ai", { body });
  if (!error && data) return data;
  const res = (error as { context?: unknown } | null)?.context;
  if (res instanceof Response) {
    const said = await res.json().catch(() => null) as { error?: string; message?: string } | null;
    if (said?.error && said.message) throw new ApiError(said.message, { code: said.error, status: res.status, plain: true });
    throw new ApiError("The assistant can't be reached right now.", { status: res.status, plain: true });
  }
  throw new ApiError("No connection. The assistant needs internet.", { plain: true });
}

/** The server counts by the day in India for everyone, whatever the profile's time zone. */
export async function fetchAiUsage(client: ApiClient, demo: boolean): Promise<{ used: number; allowed: number }> {
  const { data, error } = await client.from("ai_usage").select("count").eq("day", toLocalDate(new Date(), "Asia/Kolkata")).maybeSingle();
  if (error) unwrap({ data: null, error });
  return { used: data?.count ?? 0, allowed: demo ? 5 : 30 };
}
