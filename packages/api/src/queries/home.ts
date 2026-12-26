import type { ApiClient } from "../client";
import { ApiError, unwrap } from "../errors";
import { toQuietHours } from "@financetask/core";
import { toCategory, toCurrency, toTask, type Category, type Profile, type Task } from "../mappers";

export async function listCategories(client: ApiClient): Promise<Category[]> {
  return unwrap(await client.from("categories").select("*").order("name", { ascending: true })).map(toCategory);
}

export async function fetchProfile(client: ApiClient, userId: string): Promise<Omit<Profile, "email">> {
  const res = await client.from("profiles").select("full_name, timezone, currency, is_demo, week_start, avatar_url, quiet_hours").eq("id", userId).single();
  const p = unwrap(res);
  return { fullName: p.full_name, timezone: p.timezone, currency: toCurrency(p.currency), isDemo: p.is_demo, weekStart: p.week_start === 0 ? 0 : 1, avatarPath: p.avatar_url, quietHours: toQuietHours(p.quiet_hours) };
}

/** Open tasks, soonest due first, undated last. */
export async function listOpenTasks(client: ApiClient, limit: number): Promise<Task[]> {
  const res = await client
    .from("tasks")
    .select("*")
    .is("deleted_at", null)
    .in("status", ["todo", "in_progress"])
    .order("due_at", { ascending: true, nullsFirst: false })
    .limit(limit);
  return unwrap(res).map(toTask);
}

export async function completeTask(client: ApiClient, id: string): Promise<void> {
  const res = await client
    .from("tasks")
    .update({ status: "done", completed_at: new Date().toISOString() })
    .eq("id", id)
    .select("id");
  if (unwrap(res).length === 0) throw new ApiError("Task not found", { code: "PGRST116", status: 404 });
}
