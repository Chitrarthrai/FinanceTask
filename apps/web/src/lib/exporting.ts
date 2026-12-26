import { exportRows, type ApiClient, type ExportTable } from "@financetask/api";
import { csvFiles } from "@financetask/core";
import { download } from "./csv";

export const EVERYTHING: ExportTable[] = ["transactions", "tasks", "notes", "categories", "recurring_rules", "budget_versions", "month_notes", "payee_names"];

/** Downloads a file for each table that has something in it, and says which. Everything is read first, so a failure never leaves half an export behind. */
export async function exportFiles(client: ApiClient, tables: ExportTable[], timeZone: string): Promise<string[]> {
  const [names, ...rows] = await Promise.all([exportRows(client, "categories"), ...tables.map((t) => exportRows(client, t))]);
  const files = csvFiles(tables.map((t, i) => [t, rows[i]]), names, timeZone);
  for (const f of files) download(`financetask-${f.name}.csv`, f.text);
  return files.map((f) => f.name);
}
