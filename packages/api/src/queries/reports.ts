import { type LocalDate } from "@financetask/core";
import type { ApiClient } from "../client";
import { unwrap } from "../errors";
import { toTransaction, type Transaction } from "../mappers";

const PAGE = 1000; // the server never sends more rows than this at once

/** Everything logged in a year, oldest first. */
export async function listYear(client: ApiClient, year: string): Promise<Transaction[]> {
  const out: Transaction[] = [];
  for (let from = 0; ; from += PAGE) {
    const rows = unwrap(await client.from("transactions").select("*").gte("local_date", `${year}-01-01`).lte("local_date", `${year}-12-31`)
      .is("deleted_at", null).order("occurred_at", { ascending: true }).order("id", { ascending: true }).range(from, from + PAGE - 1));
    out.push(...rows.map(toTransaction));
    if (rows.length < PAGE) return out;
  }
}

/** The day of the first thing ever logged, or null. */
export async function firstLogged(client: ApiClient): Promise<LocalDate | null> {
  const rows = unwrap(await client.from("transactions").select("local_date").is("deleted_at", null).order("local_date", { ascending: true }).limit(1));
  return rows[0]?.local_date ?? null;
}

/** The note kept with a month's report; empty when there is none. `month` is `YYYY-MM`. */
export async function fetchMonthNote(client: ApiClient, month: string): Promise<string> {
  return unwrap(await client.from("month_notes").select("body").eq("month", `${month}-01`))[0]?.body ?? "";
}

export async function saveMonthNote(client: ApiClient, userId: string, month: string, body: string): Promise<void> {
  unwrap(await client.from("month_notes").upsert({ user_id: userId, month: `${month}-01`, body: body.trim() }, { onConflict: "user_id,month" }).select("month"));
}
