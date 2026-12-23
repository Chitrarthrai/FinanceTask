import { vi } from "vitest";
// Test helper: in-memory stand-in for the slice of supabase-js the api layer uses.
import type { ApiClient } from "./client";

export type Row = Record<string, unknown>;
type Result = { data: unknown; error: { message: string; code: string } | null; status: number };

export function makeFakeClient(opts: { userId?: string | null; insertError?: { message: string; code: string }; tables?: Record<string, Row[]> } = {}) {
  const rows: Row[] = opts.tables?.transactions ?? [];
  const insert = vi.fn();
  const userId = opts.userId === undefined ? "user-1" : opts.userId;

  function builder(table: string) {
    let mode: "select" | "update" | "insert" = "select";
    let patch: Row = {};
    let inserted: Row | null = null;
    const filters: Array<(r: Row) => boolean> = [];
    let orderBy: { col: string; asc: boolean } | null = null;
    let single = false;

    const run = (): Result => {
      if (table !== "transactions") {
        const found = (opts.tables?.[table] ?? []).filter((r) => filters.every((f) => f(r)));
        return { data: single ? found[0] ?? null : found, error: null, status: 200 };
      }
      if (mode === "insert") {
        if (opts.insertError) return { data: null, error: opts.insertError, status: 403 };
        if (inserted?.id && rows.some((r) => r.id === inserted?.id)) return { data: null, error: { message: "duplicate key", code: "23505" }, status: 409 };
        const row: Row = {
          id: `id-${rows.length + 1}`, deleted_at: null, source: "manual", review_status: "approved",
          local_date: String(inserted?.occurred_at).slice(0, 10), category_id: null, notes: null,
          payment_method: null, receipt_path: null, ...inserted,
        };
        rows.push(row);
        return { data: row, error: null, status: 201 };
      }
      let matched = rows.filter((r) => filters.every((f) => f(r)));
      if (mode === "update") {
        matched.forEach((r) => Object.assign(r, patch));
        return { data: matched, error: null, status: 200 };
      }
      if (orderBy) {
        const { col, asc } = orderBy;
        matched = [...matched].sort((a, b) => (String(a[col]) < String(b[col]) ? -1 : 1) * (asc ? 1 : -1));
      }
      return { data: single ? matched[0] ?? null : matched, error: null, status: 200 };
    };

    const b: Record<string, unknown> = {
      select: () => b,
      insert: (r: Row) => { insert(r); mode = "insert"; inserted = r; return b; },
      update: (p: Row) => { mode = "update"; patch = p; return b; },
      gte: (c: string, v: string) => { filters.push((r) => String(r[c]) >= v); return b; },
      lte: (c: string, v: string) => { filters.push((r) => String(r[c]) <= v); return b; },
      eq: (c: string, v: unknown) => { filters.push((r) => r[c] === v); return b; },
      is: (c: string, v: unknown) => { filters.push((r) => r[c] === v); return b; },
      order: (col: string, o: { ascending: boolean }) => { orderBy = { col, asc: o.ascending }; return b; },
      single: () => { single = true; return b; },
      maybeSingle: () => { single = true; return b; },
      then: (resolve: (r: Result) => unknown, reject: (e: unknown) => unknown) =>
        Promise.resolve(run()).then(resolve, reject),
    };
    return b;
  }

  const client = {
    from: vi.fn((t: string) => builder(t)),
    auth: {
      getSession: vi.fn(async () => ({ data: { session: userId ? { user: { id: userId } } : null }, error: null })),
      getUser: vi.fn(async () => ({ data: { user: userId ? { id: userId } : null }, error: null })),
    },
  };
  return { client: client as unknown as ApiClient, rows, insert, raw: client };
}
