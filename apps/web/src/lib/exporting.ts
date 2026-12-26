import { exportRows, type ApiClient, type ExportTable } from "@financetask/api";
import { toLocalDate, toLocalTime } from "@financetask/core";
import { download, toCsv } from "./csv";

export const EVERYTHING: ExportTable[] = ["transactions", "tasks", "notes", "categories", "recurring_rules", "budget_versions", "month_notes", "payee_names"];
const FILE: Record<ExportTable, string> = { transactions: "transactions", tasks: "tasks", notes: "notes", categories: "categories", recurring_rules: "repeats", budget_versions: "budget", month_notes: "report-notes", payee_names: "upi-names" };

/** Downloads a file for each table that has something in it, and says which. Everything is read first, so a failure never leaves half an export behind. */
export async function exportFiles(client: ApiClient, tables: ExportTable[], timeZone: string): Promise<string[]> {
  const [names, ...rows] = await Promise.all([exportRows(client, "categories"), ...tables.map((t) => exportRows(client, t))]);
  const byId = new Map(names.map((c) => [c.id, c.name]));
  const readable = (row: Record<string, unknown>) => Object.fromEntries(Object.entries(row).flatMap(([k, v]): [string, unknown][] => {
    if (k === "user_id" || k === "deleted_at") return [];
    if (k === "category_id") return [["category", byId.get(v) ?? ""]];
    // Times as the person's own clock shows them.
    if (k.endsWith("_at") && typeof v === "string") { const at = new Date(v); return [[k, `${toLocalDate(at, timeZone)} ${toLocalTime(at, timeZone)}`]]; }
    return [[k, v]];
  }));
  const full = tables.flatMap((t, i) => (rows[i].length ? [[FILE[t], rows[i]] as const] : []));
  for (const [name, list] of full) download(`financetask-${name}.csv`, toCsv(list.map(readable)));
  return full.map(([name]) => name);
}
