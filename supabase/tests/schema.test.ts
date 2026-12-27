import type { PGlite, Transaction } from "@electric-sql/pglite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { asAnon, asUser, createAuthUser, createTestDb } from "./harness";

const A = "aaaaaaaa-0000-4000-8000-00000000000a";
const B = "bbbbbbbb-0000-4000-8000-00000000000b";

type Db = PGlite | Transaction;

let db: PGlite;

beforeEach(async () => {
  db = await createTestDb();
});
afterEach(() => db.close());

/** auth user; the handle_new_user trigger creates the profile, whose time zone we then set. */
async function signUp(id: string, timezone = "Asia/Kolkata"): Promise<void> {
  await createAuthUser(db, { id, email: `${id}@test.local` });
  await db.query("update public.profiles set timezone = $2 where id = $1", [id, timezone]);
}

async function insertExpense(
  q: Db,
  userId: string,
  fields: { amount?: number; occurredAt?: string; categoryId?: string | null } = {},
): Promise<string> {
  const r = await q.query<{ id: string }>(
    `insert into public.transactions (user_id, type, amount, title, occurred_at, category_id)
     values ($1, 'expense', $2, 'Chai', $3, $4) returning id`,
    [userId, fields.amount ?? 20, fields.occurredAt ?? "2026-12-21T06:00:00Z", fields.categoryId ?? null],
  );
  return r.rows[0]!.id;
}

/** Idempotent on (user_id, lower(name)) so a default-category seed can't break tests. */
async function insertCategory(q: Db, userId: string, name: string): Promise<string> {
  await q.query(
    `insert into public.categories (user_id, name, kind) values ($1, $2, 'pocket')
     on conflict (user_id, lower(name)) do nothing`,
    [userId, name],
  );
  const r = await q.query<{ id: string }>(
    "select id from public.categories where user_id = $1 and lower(name) = lower($2)",
    [userId, name],
  );
  return r.rows[0]!.id;
}

async function insertTask(q: Db, userId: string, categoryId: string | null = null): Promise<string> {
  const r = await q.query<{ id: string }>(
    "insert into public.tasks (user_id, title, category_id) values ($1, 'Pay rent', $2) returning id",
    [userId, categoryId],
  );
  return r.rows[0]!.id;
}

async function count(q: Db, sql: string, params: unknown[] = []): Promise<number> {
  const r = await q.query<{ n: number }>(`select count(*)::int as n from (${sql}) s`, params);
  return r.rows[0]!.n;
}

describe("local_date", () => {
  it("puts 00:30 IST on 1 Jan in January for an IST user", async () => {
    await signUp(A);
    const id = await insertExpense(db, A, { occurredAt: "2025-12-31T19:00:00Z" });
    const r = await db.query<{ d: string }>(
      "select local_date::text as d from public.transactions where id = $1",
      [id],
    );
    expect(r.rows[0]!.d).toBe("2026-01-01");
  });

  it("uses the profile time zone, and recomputes when occurred_at changes", async () => {
    await signUp(A, "UTC");
    const id = await insertExpense(db, A, { occurredAt: "2025-12-31T19:00:00Z" });
    const read = async () =>
      (await db.query<{ d: string }>("select local_date::text as d from public.transactions where id = $1", [id]))
        .rows[0]!.d;
    expect(await read()).toBe("2025-12-31");

    await db.query("update public.transactions set occurred_at = '2026-01-01T01:00:00Z' where id = $1", [id]);
    expect(await read()).toBe("2026-01-01");

    // A client can't forge local_date: it is always derived from occurred_at.
    await db.query("update public.transactions set local_date = '2030-01-01' where id = $1", [id]);
    expect(await read()).toBe("2026-01-01");
  });

  it("falls back to Asia/Kolkata when the user has no profile", async () => {
    await createAuthUser(db, { id: A, email: "a@test.local" });
    await db.query("delete from public.profiles where id = $1", [A]);
    const id = await insertExpense(db, A, { occurredAt: "2025-12-31T19:00:00Z" });
    const r = await db.query<{ d: string }>(
      "select local_date::text as d from public.transactions where id = $1",
      [id],
    );
    expect(r.rows[0]!.d).toBe("2026-01-01");
  });

  it("rejects a profile with an unknown time zone", async () => {
    await createAuthUser(db, { id: A, email: "a@test.local" });
    await expect(
      db.query("update public.profiles set timezone = 'Mars/Olympus' where id = $1", [A]),
    ).rejects.toThrow(/time zone/);
  });
});

describe("constraints", () => {
  beforeEach(async () => {
    await signUp(A);
  });

  it("rejects a negative or zero amount", async () => {
    await expect(insertExpense(db, A, { amount: -5 })).rejects.toThrow(/transactions_amount_check/);
    await expect(insertExpense(db, A, { amount: 0 })).rejects.toThrow(/transactions_amount_check/);
  });

  it("rejects an unknown task status", async () => {
    await expect(
      db.query("insert into public.tasks (user_id, title, status) values ($1, 'x', 'banana')", [A]),
    ).rejects.toThrow(/invalid input value for enum task_status/);
  });

  it("requires a reason for not_done", async () => {
    await expect(
      db.query("insert into public.tasks (user_id, title, status) values ($1, 'x', 'not_done')", [A]),
    ).rejects.toThrow(/tasks_not_done_reason_check/);
    await expect(
      db.query(
        "insert into public.tasks (user_id, title, status, not_done_reason) values ($1, 'x', 'not_done', 'rained')",
        [A],
      ),
    ).resolves.toBeDefined();
  });

  it("rejects a second category whose name differs only by case", async () => {
    await insertCategory(db, A, "Food");
    await expect(
      db.query("insert into public.categories (user_id, name, kind) values ($1, 'food', 'pocket')", [A]),
    ).rejects.toThrow(/categories_user_lower_name/);
  });

  it("rejects a negative category monthly_limit", async () => {
    await expect(
      db.query(
        "insert into public.categories (user_id, name, kind, monthly_limit) values ($1, 'Fuel', 'pocket', -1)",
        [A],
      ),
    ).rejects.toThrow(/categories_monthly_limit_check/);
  });

  it("allows only one transaction per recurring rule per local_date", async () => {
    const rule = await db.query<{ id: string }>(
      `insert into public.recurring_rules (user_id, template, frequency, anchor_date, next_date)
       values ($1, '{}', 'monthly', '2026-01-31', '2026-01-31') returning id`,
      [A],
    );
    const ruleId = rule.rows[0]!.id;
    const insert = () =>
      db.query(
        `insert into public.transactions (user_id, type, amount, title, occurred_at, recurring_rule_id, source)
         values ($1, 'expense', 649, 'Netflix', '2026-01-31T04:00:00Z', $2, 'recurring')`,
        [A, ruleId],
      );
    await insert();
    await expect(insert()).rejects.toThrow(/duplicate key/);
  });

  it("scopes the recurring-occurrence key to the user, so it can't reveal another user's rows", async () => {
    const r = await db.query<{ def: string }>(
      `select pg_get_constraintdef(oid) as def from pg_constraint
       where conname = 'transactions_recurring_rule_local_date_key'`,
    );
    expect(r.rows).toEqual([{ def: "UNIQUE (user_id, recurring_rule_id, local_date)" }]);
  });

  it("maintains updated_at on update", async () => {
    const id = await insertExpense(db, A);
    await db.query("update public.transactions set updated_at = '2000-01-01' where id = $1", [id]);
    const r = await db.query<{ recent: boolean }>(
      "select updated_at > now() - interval '1 minute' as recent from public.transactions where id = $1",
      [id],
    );
    expect(r.rows[0]!.recent).toBe(true);
  });

  it("sets category_id to null, keeping user_id, when the category is deleted", async () => {
    const cat = await insertCategory(db, A, "Snacks");
    const id = await insertExpense(db, A, { categoryId: cat });
    await db.query("delete from public.categories where id = $1", [cat]);
    const r = await db.query<{ category_id: string | null; user_id: string }>(
      "select category_id, user_id from public.transactions where id = $1",
      [id],
    );
    expect(r.rows[0]).toEqual({ category_id: null, user_id: A });
  });
});

describe("row level security", () => {
  beforeEach(async () => {
    await signUp(A);
    await signUp(B);
  });

  it("user B selects none of user A's transactions", async () => {
    await asUser(db, A, (tx) => insertExpense(tx, A));
    expect(await asUser(db, A, (tx) => count(tx, "select * from public.transactions"))).toBe(1);
    expect(await asUser(db, B, (tx) => count(tx, "select * from public.transactions"))).toBe(0);
  });

  it("user B can't insert a row with user A's user_id", async () => {
    await expect(asUser(db, B, (tx) => insertExpense(tx, A))).rejects.toThrow(/row-level security/);
    await expect(asUser(db, B, (tx) => insertTask(tx, A))).rejects.toThrow(/row-level security/);
  });

  it("user B can't update or delete user A's rows", async () => {
    const id = await asUser(db, A, (tx) => insertExpense(tx, A));
    await asUser(db, B, async (tx) => {
      await tx.query("update public.transactions set amount = 1 where id = $1", [id]);
      await tx.query("delete from public.transactions where id = $1", [id]);
    });
    const r = await db.query<{ amount: string }>("select amount::text from public.transactions where id = $1", [id]);
    expect(r.rows[0]!.amount).toBe("20.00");
  });

  it("user B can't move their own row to user A", async () => {
    const id = await asUser(db, B, (tx) => insertExpense(tx, B));
    await expect(
      asUser(db, B, (tx) => tx.query("update public.transactions set user_id = $1 where id = $2", [A, id])),
    ).rejects.toThrow(/row-level security/);
  });

  it("user B can't reference user A's category, task or recurring rule", async () => {
    const catA = await asUser(db, A, (tx) => insertCategory(tx, A, "Food"));
    const taskA = await asUser(db, A, (tx) => insertTask(tx, A));
    const ruleA = await asUser(db, A, async (tx) => {
      const r = await tx.query<{ id: string }>(
        `insert into public.recurring_rules (user_id, template, frequency, anchor_date, next_date)
         values ($1, '{}', 'monthly', '2026-01-01', '2026-01-01') returning id`,
        [A],
      );
      return r.rows[0]!.id;
    });

    await expect(asUser(db, B, (tx) => insertExpense(tx, B, { categoryId: catA }))).rejects.toThrow(
      /foreign key/,
    );
    await expect(asUser(db, B, (tx) => insertTask(tx, B, catA))).rejects.toThrow(/foreign key/);
    await expect(
      asUser(db, B, (tx) =>
        tx.query("insert into public.notes (user_id, title, task_id) values ($1, 'n', $2)", [B, taskA]),
      ),
    ).rejects.toThrow(/foreign key/);
    await expect(
      asUser(db, B, (tx) =>
        tx.query(
          `insert into public.transactions (user_id, type, amount, title, recurring_rule_id)
           values ($1, 'expense', 1, 'x', $2)`,
          [B, ruleA],
        ),
      ),
    ).rejects.toThrow(/foreign key/);

    // Their own category is fine.
    const catB = await asUser(db, B, (tx) => insertCategory(tx, B, "Food"));
    await expect(asUser(db, B, (tx) => insertExpense(tx, B, { categoryId: catB }))).resolves.toBeTypeOf("string");
  });

  it("anon can read and write nothing", async () => {
    await asUser(db, A, (tx) => insertExpense(tx, A));
    // anon holds no table privileges at all, so even reads fail outright.
    const tables = (
      await db.query<{ tablename: string }>("select tablename from pg_tables where schemaname = 'public'")
    ).rows.map((r) => r.tablename);
    expect(tables.length).toBeGreaterThan(0);
    for (const t of tables) {
      await expect(asAnon(db, (tx) => count(tx, `select * from public.${t}`)), t).rejects.toThrow(
        /permission denied/,
      );
    }
    await expect(asAnon(db, (tx) => insertExpense(tx, A))).rejects.toThrow(/permission denied/);
    // and no receipts.
    await asUser(db, A, (tx) =>
      tx.query("insert into storage.objects (bucket_id, name) values ('receipts', $1)", [`${A}/a.jpg`]),
    );
    expect(await asAnon(db, (tx) => count(tx, "select * from storage.objects"))).toBe(0);
  });

  it("a user can't make themselves a demo account", async () => {
    await expect(
      asUser(db, A, (tx) => tx.query("update public.profiles set is_demo = true where id = $1", [A])),
    ).rejects.toThrow(/permission denied/);
    await asUser(db, A, (tx) => tx.query("update public.profiles set full_name = 'Asha' where id = $1", [A]));
    const r = await db.query<{ full_name: string; is_demo: boolean }>(
      "select full_name, is_demo from public.profiles where id = $1",
      [A],
    );
    expect(r.rows[0]).toEqual({ full_name: "Asha", is_demo: false });
  });

  it("a user can't delete their own profile (account deletion goes through auth.users)", async () => {
    await expect(
      asUser(db, A, (tx) => tx.query("delete from public.profiles where id = $1", [A])),
    ).rejects.toThrow(/permission denied for table profiles/);
    expect(await count(db, "select * from public.profiles where id = $1", [A])).toBe(1);
  });

  it("a demo user can't clear is_demo by deleting and re-inserting their profile", async () => {
    await db.query("update public.profiles set is_demo = true where id = $1", [A]);
    await expect(
      asUser(db, A, (tx) => tx.query("delete from public.profiles where id = $1", [A])),
    ).rejects.toThrow(/permission denied for table profiles/);
    // Users can't insert profiles at all: handle_new_user creates them.
    await expect(
      asUser(db, A, (tx) => tx.query("insert into public.profiles (id) values ($1)", [A])),
    ).rejects.toThrow(/permission denied for table profiles/);
    const r = await db.query<{ is_demo: boolean }>("select is_demo from public.profiles where id = $1", [A]);
    expect(r.rows).toEqual([{ is_demo: true }]);
  });

  it("user B probing A's recurring rule id gets a foreign key error, not a duplicate-key oracle", async () => {
    const ruleA = await asUser(db, A, async (tx) => {
      const r = await tx.query<{ id: string }>(
        `insert into public.recurring_rules (user_id, template, frequency, anchor_date, next_date)
         values ($1, '{}', 'monthly', '2026-01-31', '2026-01-31') returning id`,
        [A],
      );
      const id = r.rows[0]!.id;
      await tx.query(
        `insert into public.transactions (user_id, type, amount, title, occurred_at, recurring_rule_id, source)
         values ($1, 'expense', 649, 'Netflix', '2026-01-31T06:00:00Z', $2, 'recurring')`,
        [A, id],
      );
      return id;
    });
    await expect(
      asUser(db, B, (tx) =>
        tx.query(
          `insert into public.transactions (user_id, type, amount, title, occurred_at, recurring_rule_id)
           values ($1, 'expense', 1, 'x', '2026-01-31T06:00:00Z', $2)`,
          [B, ruleA],
        ),
      ),
    ).rejects.toThrow(/foreign key/);
  });

  it("users and anon can't truncate any public table (TRUNCATE bypasses RLS)", async () => {
    const r = await db.query<{ table_name: string; grantee: string }>(
      `select table_name, grantee from information_schema.table_privileges
       where table_schema = 'public' and privilege_type = 'TRUNCATE'
         and grantee in ('authenticated', 'anon')`,
    );
    expect(r.rows).toEqual([]);
    await asUser(db, A, (tx) => insertExpense(tx, A));
    await expect(asUser(db, B, (tx) => tx.query("truncate public.transactions"))).rejects.toThrow(
      /permission denied/,
    );
    expect(await count(db, "select * from public.transactions")).toBe(1);
  });

  it("ai_usage is read-only to users; notifications only allow marking read", async () => {
    await db.query("insert into public.ai_usage (user_id, day, count) values ($1, '2026-12-21', 5)", [A]);
    const n = await db.query<{ id: string }>(
      "insert into public.notifications (user_id, kind, dedupe_key) values ($1, 'budget', 'k1') returning id",
      [A],
    );
    const notificationId = n.rows[0]!.id;

    expect(await asUser(db, A, (tx) => count(tx, "select * from public.ai_usage"))).toBe(1);
    await expect(
      asUser(db, A, (tx) => tx.query("update public.ai_usage set count = 0 where user_id = $1", [A])),
    ).rejects.toThrow(/permission denied/);
    await expect(
      asUser(db, A, (tx) => tx.query("delete from public.ai_usage where user_id = $1", [A])),
    ).rejects.toThrow(/permission denied/);
    await expect(
      asUser(db, A, (tx) =>
        tx.query("insert into public.ai_usage (user_id, day, count) values ($1, '2026-12-22', 0)", [A]),
      ),
    ).rejects.toThrow(/permission denied/);

    await expect(
      asUser(db, A, (tx) =>
        tx.query("insert into public.notifications (user_id, kind, dedupe_key) values ($1, 'x', 'k2')", [A]),
      ),
    ).rejects.toThrow(/permission denied/);
    await expect(
      asUser(db, A, (tx) =>
        tx.query("update public.notifications set kind = 'spoof' where id = $1", [notificationId]),
      ),
    ).rejects.toThrow(/permission denied/);
    await asUser(db, A, (tx) =>
      tx.query("update public.notifications set read_at = now() where id = $1", [notificationId]),
    );
    // B can't mark A's notification read.
    await asUser(db, B, (tx) =>
      tx.query("update public.notifications set read_at = null where id = $1", [notificationId]),
    );
    const r = await db.query<{ read: boolean }>(
      "select read_at is not null as read from public.notifications where id = $1",
      [notificationId],
    );
    expect(r.rows[0]!.read).toBe(true);
  });
});

describe("receipts storage", () => {
  beforeEach(async () => {
    await signUp(A);
    await signUp(B);
  });

  const upload = (tx: Transaction, name: string) =>
    tx.query("insert into storage.objects (bucket_id, name) values ('receipts', $1)", [name]);

  it("is a private bucket", async () => {
    const r = await db.query<{ public: boolean }>("select public from storage.buckets where id = 'receipts'");
    expect(r.rows).toEqual([{ public: false }]);
  });

  it("user B can't upload to receipts/<A>/x.jpg", async () => {
    await expect(asUser(db, B, (tx) => upload(tx, `${A}/x.jpg`))).rejects.toThrow(/row-level security/);
  });

  it("user B can upload to and read their own folder, but not A's", async () => {
    await asUser(db, A, (tx) => upload(tx, `${A}/a.jpg`));
    await asUser(db, B, (tx) => upload(tx, `${B}/b.jpg`));
    const seen = await asUser(db, B, (tx) =>
      tx.query<{ name: string }>("select name from storage.objects where bucket_id = 'receipts'"),
    );
    expect(seen.rows).toEqual([{ name: `${B}/b.jpg` }]);
    await asUser(db, B, (tx) => tx.query("delete from storage.objects where name = $1", [`${A}/a.jpg`]));
    expect(await count(db, "select * from storage.objects")).toBe(2);
  });

  it("rejects a receipt_path outside the user's folder", async () => {
    await expect(
      asUser(db, B, (tx) =>
        tx.query(
          "insert into public.transactions (user_id, type, amount, title, receipt_path) values ($1, 'expense', 1, 'x', $2)",
          [B, `${A}/x.jpg`],
        ),
      ),
    ).rejects.toThrow(/transactions_receipt_path_check/);
  });
});

describe("account deletion", () => {
  it("deleting the auth user cascades: 0 rows left in every table", async () => {
    await signUp(A);
    await asUser(db, A, async (tx) => {
      const cat = await insertCategory(tx, A, "Food");
      await insertExpense(tx, A, { categoryId: cat });
      const task = await insertTask(tx, A, cat);
      await tx.query("insert into public.notes (user_id, title, task_id) values ($1, 'n', $2)", [A, task]);
      await tx.query(
        `insert into public.budget_settings (user_id, monthly_salary) values ($1, 85000)
         on conflict (user_id) do update set monthly_salary = excluded.monthly_salary`,
        [A],
      );
      await tx.query("insert into public.budget_history (user_id, month, snapshot) values ($1, '2026-11-01', '{}')", [A]);
      await tx.query(
        `insert into public.recurring_rules (user_id, template, frequency, anchor_date, next_date)
         values ($1, '{}', 'monthly', '2026-01-01', '2026-01-01')`,
        [A],
      );
      await tx.query("insert into public.push_tokens (token, user_id, platform) values ('tok', $1, 'android')", [A]);
    });
    await db.query("insert into public.notifications (user_id, kind, dedupe_key) values ($1, 'budget', 'k')", [A]);
    await db.query("insert into public.ai_usage (user_id, day, count) values ($1, '2026-12-21', 1)", [A]);
    await db.query("insert into public.month_notes (user_id, month, body) values ($1, '2026-12-01', 'x')", [A]);
    await db.query("insert into public.push_sent (user_id, key) values ($1, 'k')", [A]);
    await db.query("insert into public.payee_names (user_id, upi_id, name) values ($1, 'x@upi', 'X')", [A]);

    const tables = (
      await db.query<{ tablename: string }>(
        "select tablename from pg_tables where schemaname = 'public' order by tablename",
      )
    ).rows.map((r) => r.tablename);
    expect(tables).toEqual([
      "ai_usage",
      "budget_history",
      "budget_settings",
      "budget_versions",
      "categories",
      "month_notes",
      "notes",
      "notifications",
      "payee_names",
      "profiles",
      "push_sent",
      "push_tokens",
      "recurring_rules",
      "tasks",
      "transactions",
    ]);
    for (const t of tables) {
      expect(await count(db, `select * from public.${t}`), `${t} before delete`).toBeGreaterThan(0);
    }

    await db.query("delete from auth.users where id = $1", [A]);

    for (const t of tables) {
      expect(await count(db, `select * from public.${t}`), `${t} after delete`).toBe(0);
    }
  });
});

describe("schema hygiene", () => {
  it("enables RLS on every public table", async () => {
    const r = await db.query<{ relname: string }>(
      `select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity`,
    );
    expect(r.rows).toEqual([]);
  });

  it("has no security definer function without a fixed search_path", async () => {
    const r = await db.query<{ proname: string }>(
      `select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and p.prosecdef
         and not coalesce(p.proconfig::text[] @> array['search_path=""'], false)`,
    );
    expect(r.rows).toEqual([]);
  });
});
