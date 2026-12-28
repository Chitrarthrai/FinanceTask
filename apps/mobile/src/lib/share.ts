import { exportRows, type ApiClient } from "@financetask/api";
import { csvFiles, EVERYTHING } from "@financetask/core";
import { Directory, File, Paths } from "expo-file-system";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";

const shared = () => new Directory(Paths.cache, "shared");
/** The last file that was shared is still in the app's cache. */
export function dropShared(): void { const folder = shared(); if (folder.exists) folder.delete(); }

/** Opens the phone's share sheet, to save or send the file. The copy in the app's cache goes with the next one, or at sign-out. */
async function send(name: string, mimeType: string, fill: (to: File) => void | Promise<void>): Promise<void> {
  if (!(await Sharing.isAvailableAsync())) throw new Error("This phone can't share files.");
  dropShared();
  const folder = shared();
  folder.create();
  const file = new File(folder, name);
  await fill(file);
  await Sharing.shareAsync(file.uri, { mimeType, dialogTitle: name });
}
export const shareCsv = (name: string, text: string) => send(`${name}.csv`, "text/csv", (f) => { f.create(); f.write(`\ufeff${text}`); });
export const sharePdf = (name: string, html: string) => send(`${name}.pdf`, "application/pdf", async (f) => { new File((await Print.printToFileAsync({ html })).uri).move(f); });

/** One CSV file for each kind, into a folder the person picks. Everything is read first. Says how many; null when no folder was picked. */
export async function exportEverything(client: ApiClient, zone: string): Promise<number | null> {
  const [names, ...rows] = await Promise.all([exportRows(client, "categories"), ...EVERYTHING.map((t) => exportRows(client, t))]);
  const files = csvFiles(EVERYTHING.map((t, i) => [t, rows[i]]), names, zone);
  if (files.length === 0) return 0;
  let folder: Awaited<ReturnType<typeof Directory.pickDirectoryAsync>>;
  try { folder = await Directory.pickDirectoryAsync(); } catch (e) {
    if (/cancel/i.test(String(e))) return null;
    throw e;
  }
  for (const f of files) folder.createFile(`financetask-${f.name}.csv`, "text/csv").write(`\ufeff${f.text}`);
  return files.length;
}

const safe = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
/** A plain printed page: a title, a few totals and tables. */
export const reportHtml = (title: string, by: string | null, totals: [string, string][], tables: { title: string; head: string[]; rows: string[][] }[]) => `<!doctype html><html><head><meta charset="utf-8"><style>
@page{margin:18mm}body{font-family:sans-serif;color:#1f1b16;font-size:12px}h1{font-size:22px;margin:0}h2{font-size:15px;margin:22px 0 6px}p{color:#5d564c;margin:4px 0 16px}
.t{display:flex;gap:10px}.t div{flex:1;border:1px solid #cfc8bc;border-radius:8px;padding:10px}.t b{display:block;font-size:16px;margin-top:4px}
table{width:100%;border-collapse:collapse}td,th{text-align:right;padding:6px 4px;border-bottom:1px solid #e2dcd1}td:first-child,th:first-child{text-align:left}tr{page-break-inside:avoid}
</style></head><body><h1>${safe(title)}</h1><p>FinanceTask${by ? ` · ${safe(by)}` : ""}</p><div class="t">${totals.map(([k, v]) => `<div>${safe(k)}<b>${safe(v)}</b></div>`).join("")}</div>${tables.map((t) => `<h2>${safe(t.title)}</h2><table><tr>${t.head.map((h) => `<th>${safe(h)}</th>`).join("")}</tr>${t.rows.map((r) => `<tr>${r.map((c) => `<td>${safe(c)}</td>`).join("")}</tr>`).join("")}</table>`).join("")}</body></html>`;
