import { toMinor, type Minor } from "@financetask/core";
import type { ApiClient } from "../client";
import { unwrap } from "../errors";

/** A category reached 80% or 100% of its limit. The database writes one of each per category and month. */
export interface LimitAlert { id: string; at: string; read: boolean; categoryId: string; name: string; limit: Minor; spent: Minor; level: 80 | 100; month: string }

/** The newest 30 that this version understands. */
export async function listAlerts(client: ApiClient): Promise<LimitAlert[]> {
  const rows = unwrap(await client.from("notifications").select("id, created_at, read_at, payload").eq("kind", "category_limit").order("created_at", { ascending: false }).limit(30));
  return rows.flatMap((r) => {
    const p = r.payload as { category_id?: string; name?: string; limit?: number; spent?: number; level?: number; month?: string };
    if (!p.category_id || !p.name || p.limit == null || p.spent == null || !p.month) return [];
    return [{ id: r.id, at: r.created_at, read: r.read_at !== null, categoryId: p.category_id, name: p.name, limit: toMinor(p.limit), spent: toMinor(p.spent), level: p.level === 100 ? 100 : 80, month: p.month.slice(0, 7) } as const];
  });
}

export async function markAlertsRead(client: ApiClient, ids: string[]): Promise<void> {
  if (ids.length) unwrap(await client.from("notifications").update({ read_at: new Date().toISOString() }).in("id", ids).select("id"));
}
