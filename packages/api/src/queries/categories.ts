import { CategoryInputSchema, fromMinor, type CategoryInput } from "@financetask/core";
import type { ApiClient } from "../client";
import { ApiError, unwrap } from "../errors";
import { toCategory, type Category } from "../mappers";

/** What happens to the transactions of a deleted category. */
export type AfterDelete = { moveTo: string } | { deleteTransactions: true } | "empty";

const toRow = (input: CategoryInput) => {
  const v = CategoryInputSchema.parse(input);
  return { name: v.name, kind: v.kind, color: v.color, icon: v.icon ?? null, monthly_limit: v.monthlyLimit === null ? null : fromMinor(v.monthlyLimit) };
};

const PLAIN: [RegExp, string][] = [
  [/category_in_use/, "It has transactions, so it can't change between spending and income."],
  [/category_has_transactions/, "It has transactions now. Choose where they should go."],
  [/category_kind_mismatch/, "Spending can't be moved to an income category, or the other way round."],
  [/category_not_found/, "It isn't there any more. Reload the page."],
];
function check<T>(res: Parameters<typeof unwrap<T>>[0]): T {
  const { error } = res;
  if (error?.code === "23505") throw new ApiError("You already have a category with that name.", { code: error.code, plain: true });
  const known = error && PLAIN.find(([re]) => re.test(error.message));
  if (known) throw new ApiError(known[1], { code: error.code, plain: true });
  return unwrap<T>(res);
}

export async function createCategory(client: ApiClient, userId: string, input: CategoryInput): Promise<Category> {
  return toCategory(check(await client.from("categories").insert({ ...toRow(input), user_id: userId }).select("*").single()));
}

export async function updateCategory(client: ApiClient, id: string, input: CategoryInput): Promise<Category> {
  const [row] = check(await client.from("categories").update(toRow(input)).eq("id", id).select("*"));
  if (!row) throw new ApiError("Category not found", { code: "PGRST116", status: 404 });
  return toCategory(row);
}

export async function countInCategory(client: ApiClient, id: string): Promise<number> {
  const res = await client.from("transactions").select("id", { count: "exact", head: true }).eq("category_id", id).is("deleted_at", null);
  if (res.error) throw new ApiError(res.error.message, { code: res.error.code, status: res.status });
  return res.count ?? 0;
}

/** One step on the server: nothing is lost halfway. Returns how many transactions it had. */
export async function deleteCategory(client: ApiClient, id: string, then: AfterDelete): Promise<number> {
  return check(await client.rpc("delete_category", {
    p_category: id,
    ...(then !== "empty" && ("moveTo" in then ? { p_move_to: then.moveTo } : { p_delete_transactions: true })),
  }));
}
