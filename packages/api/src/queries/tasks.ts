import { TaskInputSchema, TaskTitleSchema, type TaskInput } from "@financetask/core";
import type { ApiClient } from "../client";
import type { Tables, TablesInsert, TablesUpdate } from "../database.types";
import { ApiError, unwrap } from "../errors";
import { toTask, type Task } from "../mappers";

const DAY = 86_400_000;
/** How long a finished task stays on the board. */
export const CLOSED_DAYS = 30;

/** Every open task, and those closed in the last 30 days. */
export async function listTasks(client: ApiClient, now = new Date()): Promise<Task[]> {
  const since = new Date(now.getTime() - CLOSED_DAYS * DAY).toISOString();
  const res = await client.from("tasks").select("*").is("deleted_at", null)
    .or(`status.in.(todo,in_progress),updated_at.gte.${since}`)
    .order("due_at", { ascending: true, nullsFirst: false }).order("created_at", { ascending: true });
  return unwrap(res).map(toTask);
}

/** Everything due between two instants, whatever became of it: a calendar page. */
export async function listTasksDue(client: ApiClient, from: string, to: string): Promise<Task[]> {
  const res = await client.from("tasks").select("*").is("deleted_at", null).gte("due_at", from).lte("due_at", to).order("due_at", { ascending: true });
  return unwrap(res).map(toTask);
}

const COLUMNS = {
  title: "title", description: "description", status: "status", priority: "priority", dueAt: "due_at", remindMinutesBefore: "remind_minutes_before",
  repeat: "repeat", categoryId: "category_id", tags: "tags", notDoneReason: "not_done_reason", completedAt: "completed_at",
} as const satisfies Record<keyof TaskInput | "completedAt", keyof Tables<"tasks">>;
export type TaskPatch = Partial<Omit<TaskInput, "description"> & { description: string | null; /** Only to put back the day it was finished. */ completedAt: string }>;

function toColumns(v: TaskPatch): TablesUpdate<"tasks"> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(v)) if (value !== undefined) out[COLUMNS[key as keyof typeof COLUMNS]] = key === "description" ? (value as string | null)?.trim() || null : value;
  return out as TablesUpdate<"tasks">;
}

/** Changes only the fields given. */
export async function updateTask(client: ApiClient, id: string, patch: TaskPatch): Promise<Task> {
  const v = { ...patch };
  if (v.title !== undefined) v.title = TaskTitleSchema.parse(v.title);
  const row = unwrap(await client.from("tasks").update(toColumns(v)).eq("id", id).select("*"))[0];
  // RLS filters silently: zero rows updated means not found / not yours.
  if (!row) throw new ApiError("Task not found", { code: "PGRST116", status: 404 });
  return toTask(row);
}

/** `id` is chosen by the form, so trying a failed save again can never add a second copy. */
export async function createTask(client: ApiClient, userId: string, id: string, input: TaskInput): Promise<Task> {
  const v = TaskInputSchema.parse(input);
  const res = await client.from("tasks").insert({ ...toColumns(v), id, user_id: userId } as TablesInsert<"tasks">).select("*");
  if (res.error?.code === "23505") return updateTask(client, id, v);
  return toTask(unwrap(res)[0]);
}

/** What puts a task back where it was, with its reason or the day it was finished. */
export const statusOf = (t: Pick<Task, "status" | "notDoneReason" | "completedAt">): TaskPatch => ({
  status: t.status, ...(t.notDoneReason && { notDoneReason: t.notDoneReason }), ...(t.completedAt && { completedAt: t.completedAt }),
});

/**
 * Records why it wasn't done. With a new date, a copy follows it, linked the way a repeating task's next one is: the
 * database keeps one per task, and takes it away again if this is undone before the copy was touched. A task that
 * repeats gets its next one from the database. If the copy can't be saved, the task goes back to where it was.
 */
export async function markNotDone(client: ApiClient, userId: string, task: Task, reason: string, newDue: string | null): Promise<void> {
  await updateTask(client, task.id, { status: "not_done", notDoneReason: reason });
  if (!newDue || task.repeat !== "none") return;
  const { title, description, priority, remindMinutesBefore, categoryId, tags } = task;
  const row = { ...toColumns({ title, description, priority, remindMinutesBefore, categoryId, tags, dueAt: newDue }), user_id: userId, repeats_task_id: task.id } as TablesInsert<"tasks">;
  let { data, error, status } = await client.from("tasks").upsert(row, { onConflict: "user_id,repeats_task_id", ignoreDuplicates: true }).select("id");
  // Nothing added: one from an earlier time is still there, edited, finished or deleted. It gets the new day.
  if (!error && data?.length === 0) ({ data, error, status } = await client.from("tasks").update({ due_at: newDue, status: "todo", deleted_at: null }).eq("repeats_task_id", task.id).select("id"));
  if (!error) return;
  try { await updateTask(client, task.id, statusOf(task)); } catch {
    throw new ApiError("It is in Not done now, but the new day wasn't saved. Save again to add it.", { plain: true });
  }
  throw new ApiError(error.message, { code: error.code, status });
}

export async function setTaskDeleted(client: ApiClient, id: string, deleted: boolean): Promise<void> {
  const res = await client.from("tasks").update({ deleted_at: deleted ? new Date().toISOString() : null }).eq("id", id).select("id");
  if (unwrap(res).length === 0) throw new ApiError("Task not found", { code: "PGRST116", status: 404 });
}
