import { toLocalDate, toLocalTime } from "./dates";

/** Quotes every cell. A leading =, +, - or @ in text would run as a formula in a spreadsheet, so it gets a quote mark. */
export function toCsv(rows: Record<string, unknown>[]): string {
  if (rows.length === 0) return "";
  const cell = (v: unknown) => {
    let s = v === null || v === undefined ? "" : typeof v === "object" ? JSON.stringify(v) : String(v);
    if (typeof v === "string" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return `"${s.replace(/"/g, '""')}"`;
  };
  const keys = Object.keys(rows[0]);
  return [keys, ...rows.map((r) => keys.map((k) => r[k]))].map((r) => r.map(cell).join(",")).join("\r\n");
}

const FILE: Record<string, string> = { recurring_rules: "repeats", budget_versions: "budget", month_notes: "report-notes", payee_names: "upi-names" };

/** A readable CSV file for each table that has something in it. `categories` gives transactions the name of theirs. */
export function csvFiles(tables: [table: string, rows: Record<string, unknown>[]][], categories: Record<string, unknown>[], timeZone: string): { name: string; text: string }[] {
  const byId = new Map(categories.map((c) => [c.id, c.name]));
  const readable = (row: Record<string, unknown>) => Object.fromEntries(Object.entries(row).flatMap(([k, v]): [string, unknown][] => {
    if (k === "user_id" || k === "deleted_at") return [];
    if (k === "category_id") return [["category", byId.get(v) ?? ""]];
    // Times as the person's own clock shows them.
    if (k.endsWith("_at") && typeof v === "string") { const at = new Date(v); return [[k, `${toLocalDate(at, timeZone)} ${toLocalTime(at, timeZone)}`]]; }
    return [[k, v]];
  }));
  return tables.flatMap(([table, rows]) => (rows.length ? [{ name: FILE[table] ?? table, text: toCsv(rows.map(readable)) }] : []));
}

/** Every table a person can take with them, in both apps. */
export const EVERYTHING = ["transactions", "tasks", "notes", "categories", "recurring_rules", "budget_versions", "month_notes", "payee_names"] as const;
