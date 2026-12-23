import type { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { asAnon, asUser, createAuthUser, createEmptyDb, createTestDb, migrate, migrationFiles } from "./harness";

const A = "aaaaaaaa-0000-4000-8000-00000000000a";
const B = "bbbbbbbb-0000-4000-8000-00000000000b";
let db: PGlite;
const rows = async <T>(sql: string, p: unknown[] = []) => (await db.query<T>(sql, p)).rows;
const as = <T>(user: string, sql: string, p: unknown[] = []) => asUser(db, user, async (tx) => (await tx.query<T>(sql, p)).rows);
/** The day in India, n days from now. */
const day = async (n = 0) => (await rows<{ d: string }>("select ((now() at time zone 'Asia/Kolkata')::date + $1::int)::text as d", [n]))[0]!.d;

beforeEach(async () => {
  db = await createTestDb();
  await createAuthUser(db, { id: A, email: "a@test.local" });
  await createAuthUser(db, { id: B, email: "b@test.local" });
}, 30_000);

afterEach(() => db.close());

describe("budget versions", () => {
  const versions = (u = A) => rows<{ d: string; s: number }>("select starts_on::text as d, monthly_salary::float8 as s from public.budget_versions where user_id = $1 order by 1", [u]);
  const salary = (n: number) => as(A, "update public.budget_settings set monthly_salary = $1 where user_id = $2", [n, A]);
  /** Pretends the budget so far was set up n days ago. */
  const age = (n: number) => db.query("update public.budget_versions set starts_on = starts_on - $1::int where user_id = $2", [n, A]);

  it("the first budget counts today, and can still be corrected that day", async () => {
    await salary(50000);
    await salary(85000);
    expect(await versions()).toEqual([{ d: await day(), s: 85000 }]);
  });

  it("a later change starts tomorrow, and the old one stays", async () => {
    await salary(85000);
    await age(3);
    await salary(90000);
    await salary(95000);
    expect(await versions()).toEqual([{ d: await day(-3), s: 85000 }, { d: await day(1), s: 95000 }]);
  });

  it("the day after a change is not a new first day", async () => {
    await salary(85000);
    await age(3);
    await salary(90000);
    await age(1);
    await salary(95000);
    expect((await versions()).map((v) => v.s)).toEqual([85000, 90000, 95000]);
  });

  it("changing only the salary day makes no version", async () => {
    await salary(85000);
    await age(3);
    await as(A, "update public.budget_settings set salary_day = 28 where user_id = $1", [A]);
    expect(await versions()).toHaveLength(1);
    await expect(as(A, "update public.budget_settings set salary_day = 32 where user_id = $1", [A])).rejects.toThrow(/check/);
  });

  it("nobody can rewrite the past, or read someone else's", async () => {
    await salary(85000);
    for (const sql of ["update public.budget_versions set monthly_salary = 1", "delete from public.budget_versions", `insert into public.budget_versions (user_id, starts_on) values ('${A}', '2020-01-01')`]) {
      await expect(as(A, sql)).rejects.toThrow(/permission denied/);
    }
    expect(await as(B, "select * from public.budget_versions where user_id = $1", [A])).toEqual([]);
    await expect(asAnon(db, (tx) => tx.query("select * from public.budget_versions"))).rejects.toThrow(/permission denied/);
  });

  it("a month snapshot keeps the budget that month had", async () => {
    await salary(85000);
    await db.query("update public.budget_versions set starts_on = '2026-01-01' where user_id = $1", [A]);
    await db.query("insert into public.budget_versions (user_id, starts_on, monthly_salary) values ($1, '2026-07-10', 99000)", [A]);
    for (const m of ["2026-06-01", "2026-07-01"]) await db.query("select public.snapshot_budget_month($1)", [m]);
    const r = await rows<{ s: number }>("select (snapshot -> 'settings' ->> 'monthly_salary')::float8 as s from public.budget_history where user_id = $1 order by month", [A]);
    expect(r.map((x) => x.s)).toEqual([85000, 99000]);
  });
});

describe("repeats", () => {
  it("a yearly rule posts once a year, on 28 February outside leap years", async () => {
    await db.query(`insert into public.recurring_rules (user_id, template, frequency, anchor_date, next_date)
      values ($1, '{"type":"expense","amount":100,"title":"Domain"}', 'yearly', '2024-02-29', '2024-02-29')`, [A]);
    await db.query("select public.process_recurring_rules('2026-12-31')");
    const r = await rows<{ d: string }>("select local_date::text as d from public.transactions where user_id = $1 order by 1", [A]);
    expect(r.map((x) => x.d)).toEqual(["2024-02-29", "2025-02-28", "2026-02-28"]);
    expect(await rows("select next_date::text as n from public.recurring_rules")).toEqual([{ n: "2027-02-28" }]);
  });
});

describe("repeating tasks", () => {
  const add = async (due: string, repeat: string, more = "") =>
    (await as<{ id: string }>(A, `insert into public.tasks (user_id, title, due_at, repeat, tags, remind_minutes_before, priority)
      values ($1, 'Task', (($2)::timestamp at time zone 'Asia/Kolkata'), $3::public.repeat_kind, '{home}', 60, 'high') returning id ${more}`, [A, due, repeat]))[0]!.id;
  const set = (id: string, status: string) => as(A, "update public.tasks set status = $2::public.task_status, not_done_reason = case when $2 = 'not_done' then 'No time' end where id = $1", [id, status]);
  const all = () => rows<{ s: string; d: string }>("select status::text as s, to_char(due_at at time zone 'Asia/Kolkata', 'YYYY-MM-DD HH24:MI') as d from public.tasks where user_id = $1 and deleted_at is null order by due_at", [A]);

  it("finishing one creates the next, with everything carried over", async () => {
    const t = await day();
    await set(await add(`${t} 08:00`, "daily"), "done");
    expect(await all()).toEqual([{ s: "done", d: `${t} 08:00` }, { s: "todo", d: `${await day(1)} 08:00` }]);
    expect(await rows("select title, tags, remind_minutes_before as r, priority::text as p, completed_at from public.tasks where status = 'todo'")).toEqual([{ title: "Task", tags: ["home"], r: 60, p: "high", completed_at: null }]);
    expect(await rows("select 1 as x from public.tasks where status = 'done' and completed_at is not null")).toHaveLength(1);
  });

  it("marking it not done also moves on to the next", async () => {
    await set(await add(`${await day()} 08:00`, "weekly"), "not_done");
    expect((await all()).map((x) => x.d)).toContain(`${await day(7)} 08:00`);
  });

  it("finishing a late one skips the days that are over, but not today", async () => {
    await set(await add(`${await day(-10)} 08:00`, "daily"), "done");
    expect((await all()).at(-1)).toEqual({ s: "todo", d: `${await day()} 08:00` });
  });

  it("taking it back removes the next one, unless that was changed", async () => {
    const id = await add(`${await day()} 08:00`, "daily");
    await set(id, "done");
    await set(id, "todo");
    expect(await all()).toHaveLength(1);
    await set(id, "done");
    await as(A, "update public.tasks set title = 'Edited' where status = 'todo' and user_id = $1", [A]);
    await set(id, "todo");
    expect(await all()).toHaveLength(2);
    await set(id, "done"); // and never a second copy
    expect(await all()).toHaveLength(2);
  });

  it("a monthly task due on the 31st returns to the 31st", async () => {
    let id = await add("2030-01-31 10:00", "monthly");
    const dues: string[] = [];
    for (let i = 0; i < 3; i++) {
      await set(id, "done");
      const n = (await rows<{ id: string; d: string }>("select id, (due_at at time zone 'Asia/Kolkata')::date::text as d from public.tasks where status = 'todo' and user_id = $1", [A]))[0]!;
      dues.push(n.d);
      id = n.id;
    }
    expect(dues).toEqual(["2030-02-28", "2030-03-31", "2030-04-30"]);
  });

  it("a task that doesn't repeat ends there, and a repeat needs a due date", async () => {
    await set(await add(`${await day()} 08:00`, "none"), "done");
    expect(await all()).toHaveLength(1);
    await expect(as(A, "insert into public.tasks (user_id, title, repeat) values ($1, 'x', 'daily')", [A])).rejects.toThrow(/tasks_repeat_due_check/);
  });
});

describe("categories", () => {
  const cat = async (name: string, u = A) => (await rows<{ id: string }>("select id from public.categories where user_id = $1 and name = $2", [u, name]))[0]!.id;
  const spend = (category: string, amount: number, on = "now()", u = A) =>
    as(u, `insert into public.transactions (user_id, category_id, type, amount, title, occurred_at) values ($1, $2, 'expense', $3, 'x', ${on})`, [u, category, amount]);

  it("new accounts start with the design's categories", async () => {
    const r = await rows<{ n: string; k: string }>("select name as n, kind::text as k from public.categories where user_id = $1", [A]);
    const of = (k: string) => r.filter((x) => x.k === k).map((x) => x.n).sort();
    expect(of("pocket")).toEqual(["Bills", "Food", "Fun", "Groceries", "Health", "Other", "Shopping", "Transport"]);
    expect([of("fixed"), of("variable"), of("income")]).toEqual([["Rent"], ["Electricity", "Internet"], ["Salary"]]);
  });

  it("remembers which group it was in, once a day, and ignores what a client sends", async () => {
    const id = await cat("Bills");
    const history = async () => (await rows<{ h: unknown }>("select kind_history as h from public.categories where id = $1", [id]))[0]!.h;
    await as(A, "update public.categories set kind = 'variable', kind_history = '[{\"kind\":\"income\",\"until\":\"2020-01-01\"}]' where id = $1", [id]);
    await as(A, "update public.categories set kind = 'fixed' where id = $1", [id]);
    expect(await history()).toEqual([{ kind: "pocket", until: await day() }]);
    await as(A, "update public.categories set kind_history = '[]', name = 'Dues' where id = $1", [id]);
    expect(await history()).toEqual([{ kind: "pocket", until: await day() }]);
  });

  it("a category in use can't switch between income and spending", async () => {
    const food = await cat("Food");
    await spend(food, 10);
    await expect(as(A, "update public.categories set kind = 'income' where id = $1", [food])).rejects.toThrow(/category_in_use/);
    await as(A, "update public.categories set kind = 'income' where id = $1", [await cat("Fun")]);
  });

  it("deleting can move everything to another category", async () => {
    const [food, fun] = [await cat("Food"), await cat("Fun")];
    await spend(food, 10);
    await spend(food, 20);
    await as(A, "insert into public.tasks (user_id, title, category_id) values ($1, 't', $2)", [A, food]);
    await as(A, `insert into public.recurring_rules (user_id, template, frequency, anchor_date, next_date) values ($1, jsonb_build_object('type','expense','amount',1,'title','r','category_id',$2::text), 'monthly', '2026-01-01', '2027-01-01')`, [A, food]);
    expect(await as(A, "select public.delete_category($1, $2) as n", [food, fun])).toEqual([{ n: 2 }]);
    expect(await rows("select 1 as x from public.transactions where category_id = $1", [fun])).toHaveLength(2);
    expect(await rows("select 1 as x from public.tasks where category_id = $1", [fun])).toHaveLength(1);
    expect(await rows("select template ->> 'category_id' as c from public.recurring_rules")).toEqual([{ c: fun }]);
    expect(await rows("select 1 as x from public.categories where id = $1", [food])).toHaveLength(0);
  });

  it("or delete its transactions and stop its repeats", async () => {
    const food = await cat("Food");
    await spend(food, 10);
    await as(A, `insert into public.recurring_rules (user_id, template, frequency, anchor_date, next_date) values ($1, jsonb_build_object('type','expense','amount',1,'title','r','category_id',$2::text), 'monthly', '2026-01-01', '2027-01-01')`, [A, food]);
    await as(A, "select public.delete_category($1, null, true)", [food]);
    expect(await rows("select 1 as x from public.transactions where deleted_at is null")).toHaveLength(0);
    expect(await rows("select active from public.recurring_rules")).toEqual([{ active: false }]);
  });

  it("never guesses what to do with transactions, and never crosses accounts or income", async () => {
    const food = await cat("Food");
    await spend(food, 10);
    await expect(as(A, "select public.delete_category($1)", [food])).rejects.toThrow(/category_has_transactions/);
    await expect(as(A, "select public.delete_category($1, $1)", [food])).rejects.toThrow(/category_not_found/);
    await expect(as(A, "select public.delete_category($1, $2)", [food, await cat("Fun", B)])).rejects.toThrow(/category_not_found/);
    await expect(as(A, "select public.delete_category($1, $2)", [food, await cat("Salary")])).rejects.toThrow(/category_kind_mismatch/);
    await expect(as(B, "select public.delete_category($1, null, true)", [food])).rejects.toThrow(/category_not_found/);
    await as(A, "select public.delete_category($1)", [await cat("Fun")]); // empty: no choice needed
  });

  describe("limit alerts", () => {
    const alerts = () => rows<{ l: number; n: string }>("select (payload ->> 'level')::int as l, payload ->> 'name' as n from public.notifications where kind = 'category_limit' order by 1");
    const limit = async (n: number) => { const id = await cat("Food"); await as(A, "update public.categories set monthly_limit = $2 where id = $1", [id, n]); return id; };

    it("warn at 80% and at 100%, once each", async () => {
      const food = await limit(100);
      await spend(food, 79);
      expect(await alerts()).toEqual([]);
      await spend(food, 1);
      await spend(food, 1);
      expect(await alerts()).toEqual([{ l: 80, n: "Food" }]);
      await spend(food, 19);
      await spend(food, 50);
      expect((await alerts()).map((a) => a.l)).toEqual([80, 100]);
    });
    it("one big expense gives one alert", async () => {
      await spend(await limit(100), 500);
      expect((await alerts()).map((a) => a.l)).toEqual([100]);
    });
    it("last month, items to review and deleted ones don't count; a lowered limit does", async () => {
      const food = await limit(100);
      await spend(food, 500, "now() - interval '40 days'");
      await as(A, "insert into public.transactions (user_id, category_id, type, amount, title, review_status) values ($1, $2, 'expense', 500, 'x', 'pending')", [A, food]);
      await as(A, "insert into public.transactions (user_id, category_id, type, amount, title, deleted_at) values ($1, $2, 'expense', 500, 'x', now())", [A, food]);
      expect(await alerts()).toEqual([]);
      await as(A, "update public.transactions set review_status = 'approved' where review_status = 'pending' and user_id = $1", [A]);
      expect((await alerts()).map((a) => a.l)).toEqual([100]);
    });
    it("lowering the limit below what is spent warns too", async () => {
      const food = await limit(1000);
      await spend(food, 90);
      await limit(100);
      expect((await alerts()).map((a) => a.l)).toEqual([80]);
    });
  });
});

describe("month notes and photos", () => {
  it("one note per month, private", async () => {
    await as(A, "insert into public.month_notes (user_id, month, body) values ($1, '2026-12-01', 'Wedding month')", [A]);
    await expect(as(A, "insert into public.month_notes (user_id, month, body) values ($1, '2026-12-02', 'x')", [A])).rejects.toThrow(/check/);
    expect(await as(B, "select * from public.month_notes")).toEqual([]);
    await expect(as(B, "insert into public.month_notes (user_id, month, body) values ($1, '2026-12-01', 'x')", [A])).rejects.toThrow(/row-level security/);
  });
  it("photos stay in the owner's folder of a private bucket", async () => {
    expect(await rows("select public from storage.buckets where id = 'avatars'")).toEqual([{ public: false }]);
    const put = (u: string, folder: string) => as(u, "insert into storage.objects (bucket_id, name, owner) values ('avatars', $1, $2)", [`${folder}/me.jpg`, u]);
    await put(A, A);
    await expect(put(B, A)).rejects.toThrow(/row-level security/);
    expect(await as(B, "select * from storage.objects")).toEqual([]);
    await expect(as(A, "update public.profiles set avatar_url = $2 where id = $1", [A, `${B}/me.jpg`])).rejects.toThrow(/profiles_avatar_url_check/);
  });
});

describe("remembered names and week start", () => {
  it("one name per UPI ID, whatever its capitals, private to its owner", async () => {
    const add = (u: string, id: string, owner = u) => as(u, "insert into public.payee_names (user_id, upi_id, name) values ($1, $2, 'Chai stall')", [owner, id]);
    await add(A, "9876@okaxis");
    await expect(add(A, "9876@okaxis")).rejects.toThrow(/duplicate key/);
    await expect(add(A, "ABC@OKAXIS")).rejects.toThrow(/check/); // stored in small letters only
    await expect(add(A, "not an id")).rejects.toThrow(/check/);
    await expect(add(B, "x@upi", A)).rejects.toThrow(/row-level security/);
    expect(await as(B, "select * from public.payee_names")).toEqual([]);
  });
  it("a name's category must be yours, and goes blank when that category is deleted", async () => {
    const id = async (u: string) => (await rows<{ id: string }>("select id from public.categories where user_id = $1 and name = 'Fun'", [u]))[0]!.id;
    const add = async (c: string) => as(A, "insert into public.payee_names (user_id, upi_id, name, category_id) values ($1, 'x@upi', 'X', $2)", [A, c]);
    await expect(add(await id(B))).rejects.toThrow(/foreign key/);
    await add(await id(A));
    await as(A, "select public.delete_category($1)", [await id(A)]);
    expect(await rows("select name, category_id as c from public.payee_names")).toEqual([{ name: "X", c: null }]);
  });
  it("the week starts on Monday unless changed to Sunday", async () => {
    expect(await rows("select week_start as w from public.profiles where id = $1", [A])).toEqual([{ w: 1 }]);
    await as(A, "update public.profiles set week_start = 0 where id = $1", [A]);
    await expect(as(A, "update public.profiles set week_start = 3 where id = $1", [A])).rejects.toThrow(/check/);
  });
});

describe("upgrading an account that already has data", () => {
  it("keeps its budget for every past day, its categories, and its tasks", async () => {
    const old = await createEmptyDb();
    const files = migrationFiles();
    const at = files.indexOf("20261224000003_yearly.sql");
    await migrate(old, files.slice(0, at));
    await createAuthUser(old, { id: A, email: "a@test.local" });
    await createAuthUser(old, { id: B, email: "b@test.local" });
    await old.query("update public.budget_settings set monthly_salary = 85000 where user_id = $1", [A]);
    await old.query("insert into public.tasks (user_id, title, repeat, due_at) values ($1, 'no date', 'daily', null), ($1, 'dated', 'monthly', '2026-01-31T04:30Z')", [A]);
    await old.query("select public.seed_demo_data($1, '2026-12-21')", [B]);
    const names = () => old.query("select name from public.categories where user_id = $1 order by 1", [A]);
    const before = (await names()).rows;
    await migrate(old, files.slice(at));
    expect((await old.query("select starts_on::text as d, monthly_salary::float8 as s from public.budget_versions where user_id = $1", [A])).rows).toEqual([{ d: "2000-01-01", s: 85000 }]);
    expect((await names()).rows).toEqual(before);
    expect((await old.query("select title, repeat::text as r, series_anchor::text as a from public.tasks where user_id = $1 order by 1", [A])).rows)
      .toEqual([{ title: "dated", r: "monthly", a: "2026-01-31" }, { title: "no date", r: "none", a: null }]);
    expect((await old.query("select (fixed_items -> 0 ->> 'due_day')::int as d from public.budget_settings where user_id = $1", [B])).rows).toEqual([{ d: 1 }]);
    await old.close();
  });
});

describe("demo", () => {
  it("has a budget from its first month, due days, and this month's alerts", async () => {
    const seed = async () => db.query("select public.seed_demo_data($1, $2)", [A, await day()]);
    await seed();
    await as(A, "update public.budget_settings set monthly_salary = 1 where user_id = $1", [A]);
    await as(A, "insert into public.month_notes (user_id, month, body) values ($1, '2026-12-01', 'junk')", [A]);
    await seed();
    const first = (await rows<{ d: string }>("select min(local_date)::text as d from public.transactions where user_id = $1", [A]))[0]!.d;
    expect(await rows("select starts_on::text as d, monthly_salary::float8 as s from public.budget_versions where user_id = $1", [A])).toEqual([{ d: first, s: 85000 }]);
    expect(await rows("select x ->> 'name' as n, (x ->> 'due_day')::int as d from public.budget_settings, jsonb_array_elements(fixed_items || variable_items) x where user_id = $1", [A]))
      .toEqual([{ n: "Rent", d: 1 }, { n: "Maid", d: 1 }, { n: "Insurance", d: 1 }, { n: "Electricity", d: null }, { n: "Internet", d: 28 }]);
    expect(await rows("select * from public.month_notes where user_id = $1", [A])).toEqual([]);
  });
});
