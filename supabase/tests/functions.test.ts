import type { PGlite, Transaction } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { asAnon, asUser, createAuthUser, createTestDb } from "./harness";

const A = "aaaaaaaa-0000-4000-8000-00000000000a";
const B = "bbbbbbbb-0000-4000-8000-00000000000b";

type Db = PGlite | Transaction;

interface Summary {
  income: number;
  expenses: number;
  net: number;
  by_category: { category_id: string | null; name: string | null; color: string | null; kind: string | null; amount: number }[];
  by_day: { date: string; amount: number }[];
}

let db: PGlite;

beforeEach(async () => {
  db = await createTestDb();
});
afterEach(() => db.close());

async function signUp(id: string, timezone?: string): Promise<void> {
  await createAuthUser(db, { id, email: `${id}@test.local` });
  if (timezone) await db.query("update public.profiles set timezone = $2 where id = $1", [id, timezone]);
}

async function count(q: Db, sql: string, params: unknown[] = []): Promise<number> {
  const r = await q.query<{ n: number }>(`select count(*)::int as n from (${sql}) s`, params);
  return r.rows[0]!.n;
}

async function categoryId(q: Db, userId: string, name: string): Promise<string> {
  const r = await q.query<{ id: string }>(
    "select id from public.categories where user_id = $1 and lower(name) = lower($2)",
    [userId, name],
  );
  return r.rows[0]!.id;
}

async function insertTx(
  q: Db,
  userId: string,
  f: {
    type?: "expense" | "income";
    amount: number;
    occurredAt: string;
    categoryId?: string | null;
    source?: string;
    reviewStatus?: string;
    deleted?: boolean;
  },
): Promise<string> {
  const r = await q.query<{ id: string }>(
    `insert into public.transactions
       (user_id, type, amount, title, occurred_at, category_id, source, review_status, deleted_at)
     values ($1, $2, $3, 't', $4, $5, $6::public.tx_source, $7::public.review_status,
             case when $8 then now() end)
     returning id`,
    [
      userId,
      f.type ?? "expense",
      f.amount,
      f.occurredAt,
      f.categoryId ?? null,
      f.source ?? "manual",
      f.reviewStatus ?? "approved",
      f.deleted ?? false,
    ],
  );
  return r.rows[0]!.id;
}

function summary(userId: string, month: string): Promise<Summary> {
  return asUser(db, userId, async (tx) => {
    const r = await tx.query<{ s: Summary }>("select public.get_month_summary($1) as s", [month]);
    return r.rows[0]!.s;
  });
}

async function insertRule(
  userId: string,
  f: {
    frequency?: string;
    anchor: string;
    next?: string;
    end?: string | null;
    active?: boolean;
    template?: Record<string, unknown>;
  },
): Promise<string> {
  const r = await db.query<{ id: string }>(
    `insert into public.recurring_rules (user_id, template, frequency, anchor_date, next_date, end_date, active)
     values ($1, $2, $3::public.repeat_kind, $4, $5, $6, $7) returning id`,
    [
      userId,
      JSON.stringify(f.template ?? { type: "expense", amount: 649, title: "Netflix" }),
      f.frequency ?? "monthly",
      f.anchor,
      f.next ?? f.anchor,
      f.end ?? null,
      f.active ?? true,
    ],
  );
  return r.rows[0]!.id;
}

async function runRecurring(until: string): Promise<number> {
  const r = await db.query<{ n: number }>("select public.process_recurring_rules($1) as n", [until]);
  return r.rows[0]!.n;
}

async function ruleDates(ruleId: string): Promise<string[]> {
  const r = await db.query<{ d: string }>(
    "select local_date::text as d from public.transactions where recurring_rule_id = $1 order by local_date",
    [ruleId],
  );
  return r.rows.map((x) => x.d);
}

describe("handle_new_user", () => {
  it("creates 1 profile, 1 budget_settings row and the default categories", async () => {
    await createAuthUser(db, { id: A, email: "a@test.local" });
    expect(await count(db, "select * from public.profiles where id = $1", [A])).toBe(1);
    const bs = await db.query(
      `select monthly_salary::float8 as salary, fixed_items, variable_items, savings_mode,
              savings_value::float8 as savings_value, emergency_fund::float8 as emergency_fund
       from public.budget_settings where user_id = $1`,
      [A],
    );
    expect(bs.rows).toEqual([
      {
        salary: 0,
        fixed_items: [],
        variable_items: [],
        savings_mode: "percent",
        savings_value: 20,
        emergency_fund: 0,
      },
    ]);
    const cats = await db.query<{ name: string; kind: string }>(
      "select name, kind::text from public.categories where user_id = $1 order by name",
      [A],
    );
    expect(cats.rows).toEqual([
      { name: "Bills", kind: "pocket" },
      { name: "Electricity", kind: "variable" },
      { name: "Food", kind: "pocket" },
      { name: "Fun", kind: "pocket" },
      { name: "Groceries", kind: "pocket" },
      { name: "Health", kind: "pocket" },
      { name: "Internet", kind: "variable" },
      { name: "Other", kind: "pocket" },
      { name: "Rent", kind: "fixed" },
      { name: "Salary", kind: "income" },
      { name: "Shopping", kind: "pocket" },
      { name: "Transport", kind: "pocket" },
    ]);
  });

  it("takes full_name from the sign-up metadata and defaults the profile", async () => {
    await db.query(
      `insert into auth.users (id, email, raw_user_meta_data) values ($1, 'a@test.local', '{"full_name":"Asha"}')`,
      [A],
    );
    const r = await db.query("select full_name, timezone, currency, is_demo from public.profiles where id = $1", [A]);
    expect(r.rows).toEqual([{ full_name: "Asha", timezone: "Asia/Kolkata", currency: "INR", is_demo: false }]);
  });
});

describe("get_month_summary", () => {
  beforeEach(async () => {
    await signUp(A);
    await signUp(B);
  });

  it("has one signature: calling it twice with one argument works", async () => {
    await asUser(db, A, async (tx) => {
      await tx.query("select public.get_month_summary('2026-12-01')");
      await tx.query("select public.get_month_summary('2026-12-01')");
    });
    const r = await db.query<{ n: number }>(
      "select count(*)::int as n from pg_proc where proname = 'get_month_summary'",
    );
    expect(r.rows[0]!.n).toBe(1);
  });

  it("puts the 00:30 IST expense on 1 Jan in January, not December", async () => {
    await insertTx(db, A, { amount: 300, occurredAt: "2025-12-31T19:00:00Z" });
    expect((await summary(A, "2026-01-15")).expenses).toBe(300);
    expect((await summary(A, "2025-12-01")).expenses).toBe(0);
  });

  it("excludes soft-deleted, pending and rejected rows", async () => {
    await insertTx(db, A, { amount: 100, occurredAt: "2026-12-10T06:00:00Z" });
    await insertTx(db, A, { amount: 999, occurredAt: "2026-12-10T06:00:00Z", deleted: true });
    await insertTx(db, A, {
      amount: 555,
      occurredAt: "2026-12-10T06:00:00Z",
      source: "shared_sms",
      reviewStatus: "pending",
    });
    await insertTx(db, A, {
      amount: 777,
      occurredAt: "2026-12-10T06:00:00Z",
      source: "shared_sms",
      reviewStatus: "rejected",
    });
    const s = await summary(A, "2026-12-01");
    expect(s.expenses).toBe(100);
    expect(s.by_day).toEqual([{ date: "2026-12-10", amount: 100 }]);
  });

  it("returns income, expenses, net, by_category and by_day for the caller only", async () => {
    const food = await categoryId(db, A, "Food");
    const salary = await categoryId(db, A, "Salary");
    await insertTx(db, A, { type: "income", amount: 85000, occurredAt: "2026-12-01T04:00:00Z", categoryId: salary });
    await insertTx(db, A, { amount: 120.5, occurredAt: "2026-12-03T06:00:00Z", categoryId: food });
    await insertTx(db, A, { amount: 79.5, occurredAt: "2026-12-03T08:00:00Z", categoryId: food });
    await insertTx(db, A, { amount: 50, occurredAt: "2026-12-05T08:00:00Z" });
    await insertTx(db, A, { amount: 10, occurredAt: "2026-11-30T08:00:00Z" }); // other month
    await insertTx(db, B, { amount: 5000, occurredAt: "2026-12-03T06:00:00Z" }); // other user

    const s = await summary(A, "2026-12-21");
    expect(s.income).toBe(85000);
    expect(s.expenses).toBe(250);
    expect(s.net).toBe(84750);
    expect(s.by_category).toEqual([
      { category_id: food, name: "Food", color: expect.any(String), kind: "pocket", amount: 200 },
      { category_id: null, name: null, color: null, kind: null, amount: 50 },
    ]);
    expect(s.by_day).toEqual([
      { date: "2026-12-03", amount: 200 },
      { date: "2026-12-05", amount: 50 },
    ]);

    const empty = await summary(B, "2026-11-01");
    expect(empty).toEqual({ income: 0, expenses: 0, net: 0, by_category: [], by_day: [] });
  });

  it("is executable by authenticated only", async () => {
    await expect(asAnon(db, (tx) => tx.query("select public.get_month_summary('2026-12-01')"))).rejects.toThrow(
      /permission denied/,
    );
  });
});

describe("process_recurring_rules", () => {
  beforeEach(async () => {
    await signUp(A);
  });

  it("inserts Jan 31, Feb 28, Mar 31, Apr 30 for a rule anchored on Jan 31, then nothing", async () => {
    const rule = await insertRule(A, { anchor: "2026-01-31" });
    expect(await runRecurring("2026-04-30")).toBe(4);
    expect(await ruleDates(rule)).toEqual(["2026-01-31", "2026-02-28", "2026-03-31", "2026-04-30"]);
    const next = await db.query<{ d: string }>(
      "select next_date::text as d from public.recurring_rules where id = $1",
      [rule],
    );
    expect(next.rows[0]!.d).toBe("2026-05-31");

    expect(await runRecurring("2026-04-30")).toBe(0);

    // Even if next_date is wound back, the (user_id, recurring_rule_id, local_date) key stops duplicates.
    await db.query("update public.recurring_rules set next_date = anchor_date where id = $1", [rule]);
    expect(await runRecurring("2026-04-30")).toBe(0);
    expect(await ruleDates(rule)).toHaveLength(4);
  });

  it("copies the template and posts at noon on the occurrence date in the user's time zone", async () => {
    await db.query("update public.profiles set timezone = 'Pacific/Honolulu' where id = $1", [A]);
    const food = await categoryId(db, A, "Food");
    const rule = await insertRule(A, {
      anchor: "2026-03-01",
      template: { type: "expense", amount: 1499.5, title: "Gym", category_id: food, payment_method: "card", notes: "n" },
    });
    expect(await runRecurring("2026-03-01")).toBe(1);
    const r = await db.query(
      `select type::text, amount::text, title, category_id, payment_method, notes, source::text,
              review_status::text, local_date::text,
              to_char(occurred_at at time zone 'Pacific/Honolulu', 'YYYY-MM-DD HH24:MI') as local_time
       from public.transactions where recurring_rule_id = $1`,
      [rule],
    );
    expect(r.rows).toEqual([
      {
        type: "expense",
        amount: "1499.50",
        title: "Gym",
        category_id: food,
        payment_method: "card",
        notes: "n",
        source: "recurring",
        review_status: "approved",
        local_date: "2026-03-01",
        local_time: "2026-03-01 12:00",
      },
    ]);
  });

  it("handles daily and weekly rules, end_date and inactive rules", async () => {
    const daily = await insertRule(A, { frequency: "daily", anchor: "2026-02-26" });
    const weekly = await insertRule(A, { frequency: "weekly", anchor: "2026-02-03", end: "2026-02-20" });
    const off = await insertRule(A, { anchor: "2026-01-01", active: false });
    expect(await runRecurring("2026-03-02")).toBe(5 + 3);
    expect(await ruleDates(daily)).toEqual(["2026-02-26", "2026-02-27", "2026-02-28", "2026-03-01", "2026-03-02"]);
    expect(await ruleDates(weekly)).toEqual(["2026-02-03", "2026-02-10", "2026-02-17"]);
    expect(await ruleDates(off)).toEqual([]);
    // The ended weekly rule posts nothing more.
    expect(await runRecurring("2026-03-31")).toBe(29);
    expect(await ruleDates(weekly)).toHaveLength(3);
  });

  it("posts at most 400 occurrences per rule per run, and later runs continue the backfill", async () => {
    const rule = await insertRule(A, { frequency: "daily", anchor: "2021-12-21" });
    const next = async () =>
      (
        await db.query<{ d: string }>("select next_date::text as d from public.recurring_rules where id = $1", [rule])
      ).rows[0]!.d;

    expect(await runRecurring("2026-12-21")).toBe(400);
    expect(await next()).toBe("2023-01-25"); // anchor + 400 days: the first occurrence not yet posted
    const dates = await ruleDates(rule);
    expect([dates[0], dates[399], dates.length]).toEqual(["2021-12-21", "2023-01-24", 400]);

    expect(await runRecurring("2026-12-21")).toBe(400);
    expect(await next()).toBe("2024-02-29");
    expect(await ruleDates(rule)).toHaveLength(800);
  });

  it("rejects a rule anchored before 2000-01-01", async () => {
    await expect(insertRule(A, { frequency: "daily", anchor: "0001-01-01" })).rejects.toThrow(
      /recurring_rules_dates_check/,
    );
    await expect(
      asUser(db, A, (tx) =>
        tx.query(
          `insert into public.recurring_rules (user_id, template, frequency, anchor_date, next_date)
           values ($1, '{}', 'daily', '1999-12-31', '1999-12-31')`,
          [A],
        ),
      ),
    ).rejects.toThrow(/recurring_rules_dates_check/);
  });

  it("skips a rule with a broken template without blocking the others", async () => {
    await insertRule(A, { anchor: "2026-01-01", template: { title: "no amount" } });
    const good = await insertRule(A, { anchor: "2026-01-01" });
    expect(await runRecurring("2026-01-01")).toBe(1);
    expect(await ruleDates(good)).toEqual(["2026-01-01"]);
  });
});

describe("job and seed functions are not callable by users", () => {
  beforeEach(async () => {
    await signUp(A);
  });

  for (const call of [
    "select public.process_recurring_rules()",
    "select public.process_recurring_rules('2026-12-21')",
    "select public.snapshot_budget_month('2026-12-01')",
    "select public.purge_soft_deleted()",
    `select public.seed_demo_data('${A}', '2026-12-21')`,
    "select public.reset_demo_accounts()",
  ]) {
    it(`authenticated: ${call}`, async () => {
      await expect(asUser(db, A, (tx) => tx.query(call))).rejects.toThrow(/permission denied/);
      await expect(asAnon(db, (tx) => tx.query(call))).rejects.toThrow(/permission denied/);
    });
  }
});

describe("snapshot_budget_month", () => {
  it("upserts one budget_history row per user for the month", async () => {
    await signUp(A);
    await signUp(B);
    await db.query("update public.budget_settings set monthly_salary = 85000 where user_id = $1", [A]);
    await insertTx(db, A, { amount: 200, occurredAt: "2026-11-10T06:00:00Z" });

    const run = async () =>
      (await db.query<{ n: number }>("select public.snapshot_budget_month('2026-11-30') as n")).rows[0]!.n;
    expect(await run()).toBe(2);
    await insertTx(db, A, { amount: 100, occurredAt: "2026-11-11T06:00:00Z" });
    expect(await run()).toBe(2);

    const r = await db.query<{ month: string; snapshot: { expenses: number; settings: { monthly_salary: number } } }>(
      "select month::text, snapshot from public.budget_history where user_id = $1",
      [A],
    );
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0]!.month).toBe("2026-11-01");
    expect(r.rows[0]!.snapshot.expenses).toBe(300);
    expect(r.rows[0]!.snapshot.settings.monthly_salary).toBe(85000);
  });
});

describe("purge_soft_deleted", () => {
  it("hard-deletes only rows soft-deleted longer ago than the interval", async () => {
    await signUp(A);
    const old = await insertTx(db, A, { amount: 1, occurredAt: "2026-12-01T06:00:00Z" });
    const recent = await insertTx(db, A, { amount: 2, occurredAt: "2026-12-01T06:00:00Z", deleted: true });
    const live = await insertTx(db, A, { amount: 3, occurredAt: "2026-12-01T06:00:00Z" });
    await db.query("update public.transactions set deleted_at = now() - interval '2 days' where id = $1", [old]);
    await db.query(
      `insert into public.tasks (user_id, title, deleted_at) values ($1, 'old', now() - interval '3 days'), ($1, 'live', null)`,
      [A],
    );
    await db.query(
      `insert into public.notes (user_id, title, deleted_at) values ($1, 'old', now() - interval '3 days'), ($1, 'live', null)`,
      [A],
    );

    const r = await db.query<{ n: number }>("select public.purge_soft_deleted() as n");
    expect(r.rows[0]!.n).toBe(3);
    const ids = (await db.query<{ id: string }>("select id from public.transactions order by amount")).rows.map(
      (x) => x.id,
    );
    expect(ids).toEqual([recent, live]);
    expect(await count(db, "select * from public.tasks")).toBe(1);
    expect(await count(db, "select * from public.notes")).toBe(1);
  });

  it("rejects a negative interval", async () => {
    await expect(db.query("select public.purge_soft_deleted('-1 day')")).rejects.toThrow(/non-negative/);
  });
});

describe("guard_demo_user", () => {
  const DEMO_ERROR = /demo account is read-only for credentials/;

  beforeEach(async () => {
    await signUp(A);
    await signUp(B);
    await db.query("update public.profiles set is_demo = true where id = $1", [A]);
  });

  it("blocks password and email changes and deletion of the demo user", async () => {
    await expect(db.query("update auth.users set encrypted_password = 'x' where id = $1", [A])).rejects.toThrow(
      DEMO_ERROR,
    );
    await expect(db.query("update auth.users set email = 'new@test.local' where id = $1", [A])).rejects.toThrow(
      DEMO_ERROR,
    );
    await expect(db.query("delete from auth.users where id = $1", [A])).rejects.toThrow(DEMO_ERROR);
    expect(await count(db, "select * from auth.users where id = $1", [A])).toBe(1);
  });

  it("allows other updates to the demo user, and anything for normal users", async () => {
    await db.query("update auth.users set created_at = now() where id = $1", [A]);
    await db.query("update auth.users set encrypted_password = 'x', email = 'b2@test.local' where id = $1", [B]);
    await db.query("delete from auth.users where id = $1", [B]);
    expect(await count(db, "select * from auth.users where id = $1", [B])).toBe(0);
  });

  it("maintenance path: clearing is_demo (service role / owner only) lifts the guard", async () => {
    await db.query("update public.profiles set is_demo = false where id = $1", [A]);
    await db.query("delete from auth.users where id = $1", [A]);
    expect(await count(db, "select * from auth.users where id = $1", [A])).toBe(0);
  });
});

describe("seed_demo_data", () => {
  async function seed(today: string, user = A): Promise<void> {
    await db.query("select public.seed_demo_data($1, $2)", [user, today]);
  }
  /** Approved pocket money, as the apps count it. */
  const POCKET = `from public.transactions t join public.categories c on c.id = t.category_id
    where t.user_id = $1 and t.type = 'expense' and t.review_status = 'approved' and t.deleted_at is null and c.kind = 'pocket'`;
  const pocket = async (from: string, to: string) =>
    (await db.query<{ n: number }>(`select coalesce(sum(t.amount), 0)::float8 as n ${POCKET} and t.local_date between $2 and $3`, [A, from, to])).rows[0]!.n;

  beforeEach(async () => {
    await signUp(A);
  });

  it("on 21 December, every day's spending matches the design", async () => {
    await seed("2026-12-21");
    const r = await db.query<{ n: number }>(
      `select sum(t.amount)::float8 as n ${POCKET} and t.local_date >= '2026-12-01' group by t.local_date order by t.local_date`, [A]);
    expect(r.rows.map((x) => x.n)).toEqual([
      1650, 820, 1140, 540, 1810, 2900, 1280, 660, 1005, 880, 1090, 2050, 2851, 730, 910, 1190, 600, 1360, 1898, 1736, 420,
    ]);
  });

  it("on 21 December, every category's total and limit matches the design", async () => {
    await seed("2026-12-21");
    const r = await db.query<{ name: string; n: number; lim: number }>(
      `select c.name, sum(t.amount)::float8 as n, c.monthly_limit::float8 as lim ${POCKET} and t.local_date >= '2026-12-01'
       group by c.name, c.monthly_limit order by n desc`, [A]);
    expect(r.rows.map((x) => [x.name, x.n, x.lim])).toEqual([
      ["Food", 5160, 6000], ["Other", 4942, 6000], ["Fun", 4600, 5000], ["Shopping", 3440, 4000],
      ["Groceries", 2900, 5000], ["Transport", 2480, 3000], ["Bills", 2148, 2500], ["Health", 1850, 3000],
    ]);
  });

  it("writes the design's budget: 36,300 of pocket money", async () => {
    await seed("2026-12-21");
    const bs = await db.query<{ pool: number }>(
      `select (monthly_salary * (1 - savings_value / 100)
         - (select sum((x ->> 'amount')::numeric) from jsonb_array_elements(fixed_items || variable_items) x))::float8 as pool
       from public.budget_settings where user_id = $1`, [A]);
    expect(bs.rows[0]!.pool).toBe(36300);
  });

  it("has tasks in every status, notes, and two items to review that don't count", async () => {
    await seed("2026-12-21");
    const statuses = await db.query<{ status: string }>("select distinct status::text from public.tasks where user_id = $1 order by 1", [A]);
    expect(statuses.rows.map((r) => r.status)).toEqual(["done", "in_progress", "not_done", "todo"]);
    expect(await count(db, "select * from public.notes where user_id = $1", [A])).toBe(4);
    const pending = await db.query<{ source: string; raw: boolean }>(
      "select source::text, raw_text is not null as raw from public.transactions where user_id = $1 and review_status = 'pending' order by 1", [A]);
    expect(pending.rows).toEqual([{ source: "ai", raw: true }, { source: "shared_sms", raw: true }]);
  });

  it.each(["2026-12-01", "2026-12-02", "2026-12-07", "2026-12-19", "2026-12-28", "2026-12-31", "2027-03-01", "2028-02-29"])(
    "looks healthy on %s: 420 spent today, some left, nothing dated later than today", async (today) => {
      await seed(today);
      const first = `${today.slice(0, 8)}01`;
      const spentToday = await pocket(today, today);
      const before = (await pocket(first, today)) - spentToday;
      const days = new Date(Date.UTC(+today.slice(0, 4), +today.slice(5, 7), 0)).getUTCDate() - +today.slice(8) + 1;
      expect(spentToday).toBe(420);
      expect((36300 - before) / days).toBeGreaterThan(420);
      expect(await count(db, "select * from public.transactions where user_id = $1 and local_date > $2", [A, today])).toBe(0);
      // Six months to compare, each with a salary.
      expect(await count(db, "select * from public.transactions where user_id = $1 and title = 'Salary · Acme Labs'", [A])).toBe(6);
    });

  it.each(["2026-12-01", "2026-12-19", "2026-12-21"])("the nightly repeat job never doubles what the seed wrote (%s)", async (today) => {
    await seed(today);
    await runRecurring(today);
    const twice = await db.query(
      `select title, local_date from public.transactions where user_id = $1 and source = 'recurring' group by 1, 2 having count(*) > 1`, [A]);
    expect(twice.rows).toEqual([]);
    // Airtel is due on the 19th: the job adds it that day.
    if (today === "2026-12-19") expect(await count(db, "select * from public.transactions where user_id = $1 and title = 'Airtel recharge' and local_date = $2", [A, today])).toBe(1);
  });

  it("undoes everything a visitor changed", async () => {
    await seed("2026-12-21");
    const rows = () => count(db, "select * from public.transactions where user_id = $1", [A]);
    const before = await rows();
    await db.query("insert into public.transactions (user_id, type, amount, title) values ($1, 'expense', 1, 'junk')", [A]);
    await db.query("update public.categories set name = 'junk' where user_id = $1 and name = 'Food'", [A]);
    await db.query("insert into public.categories (user_id, name, kind) values ($1, 'junk 2', 'pocket')", [A]);
    await db.query("update public.budget_settings set monthly_salary = 1 where user_id = $1", [A]);
    await db.query("update public.profiles set full_name = 'junk', currency = 'USD', timezone = 'America/New_York', quiet_hours = '{}' where id = $1", [A]);
    await seed("2026-12-21");
    expect(await rows()).toBe(before);
    expect(await count(db, "select * from public.categories where user_id = $1", [A])).toBe(14);
    expect(await count(db, "select * from public.categories where user_id = $1 and name like 'junk%'", [A])).toBe(0);
    expect(await pocket("2026-12-01", "2026-12-21")).toBe(27520);
    const p = await db.query("select full_name, currency, timezone, quiet_hours, is_demo from public.profiles where id = $1", [A]);
    expect(p.rows).toEqual([{ full_name: "Aarav", currency: "INR", timezone: "Asia/Kolkata", quiet_hours: null, is_demo: true }]);
  });

  it("reset_demo_accounts resets demo accounts to today in India, and touches nobody else", async () => {
    await signUp(B);
    await insertTx(db, B, { amount: 5, occurredAt: "2026-12-01T06:00:00Z" });
    await seed("2026-11-10");
    // 19:30 UTC on the 20th is 01:00 on the 21st in India.
    const r = await db.query<{ n: number }>("select public.reset_demo_accounts('2026-12-20T19:30:00Z') as n");
    expect(r.rows[0]!.n).toBe(1);
    expect(await pocket("2026-12-21", "2026-12-21")).toBe(420);
    expect(await count(db, "select * from public.transactions where occurred_at > '2026-12-20T19:30:00Z'")).toBe(0);
    expect(await count(db, "select * from public.transactions where user_id = $1", [B])).toBe(1);
    expect(await count(db, "select * from public.profiles where id = $1 and is_demo", [B])).toBe(0);
  });

  it("refuses an unknown user", async () => {
    await expect(
      db.query("select public.seed_demo_data($1, '2026-12-21')", [B]),
    ).rejects.toThrow(/no profile/);
  });
});

describe("cron migration (against a pg_cron stub; the real extension is hosted-only)", () => {
  const migration = (name: string) => readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "migrations", name), "utf8");
  const EXTENSION = "create extension if not exists pg_cron;";

  async function applyCron(): Promise<void> {
    const sql = migration("20261221000003_cron.sql");
    expect(sql).toContain(EXTENSION);
    await db.exec(sql.replace(EXTENSION, ""));
    await db.exec(migration("20261224000002_demo_cron.sql"));
  }

  it("schedules the four named jobs once, and their commands run", async () => {
    await db.exec(`
      create schema cron;
      create table cron.job (
        jobid bigserial primary key, jobname text unique, schedule text not null, command text not null
      );
      create function cron.schedule(job_name text, schedule text, command text) returns bigint
      language sql as $$
        insert into cron.job (jobname, schedule, command) values (job_name, schedule, command)
        on conflict (jobname) do update set schedule = excluded.schedule, command = excluded.command
        returning jobid
      $$;
      create function cron.unschedule(job_name text) returns boolean
      language sql as $$ delete from cron.job where jobname = job_name returning true $$;
    `);
    await applyCron();
    await applyCron();
    const jobs = await db.query<{ jobname: string; schedule: string; command: string }>(
      "select jobname, schedule, command from cron.job order by jobname",
    );
    expect(jobs.rows.map((j) => [j.jobname, j.schedule])).toEqual([
      ["process-recurring-rules", "5 0 * * *"],
      ["purge-soft-deleted", "0 3 * * *"],
      ["reset-demo-accounts", "30 19 * * *"],
      ["snapshot-budget-month", "10 0 1 * *"],
    ]);
    await signUp(A);
    for (const j of jobs.rows) await db.query(j.command);
    expect(await count(db, "select * from public.budget_history")).toBe(1);
  });
});

describe("function privileges", () => {
  it("anon can execute no public function; authenticated only what the apps and the rules on rows need", async () => {
    const callable = async (role: string) =>
      (
        await db.query<{ proname: string }>(
          `select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.prorettype <> 'trigger'::regtype
             and has_function_privilege($1, p.oid, 'execute')
           order by 1`,
          [role],
        )
      ).rows.map((r) => r.proname);
    expect(await callable("anon")).toEqual([]);
    expect(await callable("authenticated")).toEqual(["delete_category", "delete_own_account", "get_month_summary", "is_cost_list", "may_store", "session_open"]);
    expect(await callable("service_role")).toEqual([
      "claim_ai_request",
      "claim_pushes",
      "is_cost_list",
      "may_store",
      "process_recurring_rules",
      "purge_soft_deleted",
      "reset_demo_accounts",
      "return_ai_request",
      "seed_demo_data",
      "session_open",
      "snapshot_budget_month",
    ]);
  });

  it("every security definer function in public pins search_path = ''", async () => {
    const r = await db.query<{ proname: string }>(
      `select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and p.prosecdef
         and not coalesce(p.proconfig::text[] @> array['search_path=""'], false)`,
    );
    expect(r.rows).toEqual([]);
    const definers = await db.query<{ proname: string }>(
      `select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and p.prosecdef order by 1`,
    );
    expect(definers.rows.map((x) => x.proname)).toEqual([
      "categories_check_limit",
      "check_category_limit",
      "delete_own_account",
      "guard_demo_extra",
      "guard_demo_user",
      "handle_new_user",
      "limit_rows",
      "may_store",
      "process_recurring_rules",
      "purge_soft_deleted",
      "record_budget_version",
      "reset_demo_accounts",
      "seed_demo_base",
      "seed_demo_data",
      "session_open",
      "snapshot_budget_month",
      "transactions_check_limit",
    ]);
  });
});

describe("delete_own_account", () => {
  const remove = (user: string) => asUser(db, user, (tx) => tx.query("select public.delete_own_account()"));

  it("removes the caller with everything they own, and nobody else", async () => {
    await signUp(A);
    await signUp(B);
    await remove(A);
    expect(await count(db, "select * from auth.users")).toBe(1);
    expect(await count(db, "select * from public.profiles where id = $1", [A])).toBe(0);
    expect(await count(db, "select * from public.categories where user_id = $1", [A])).toBe(0);
    expect(await count(db, "select * from public.categories where user_id = $1", [B])).toBeGreaterThan(0);
  });

  it("refuses the demo account and visitors who aren't signed in", async () => {
    await signUp(A);
    await db.query("update public.profiles set is_demo = true where id = $1", [A]);
    await expect(remove(A)).rejects.toThrow(/demo account is read-only/);
    await expect(asAnon(db, (tx) => tx.query("select public.delete_own_account()"))).rejects.toThrow(/permission denied/);
    expect(await count(db, "select * from auth.users")).toBe(1);
  });
});
