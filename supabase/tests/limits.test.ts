import type { PGlite } from "@electric-sql/pglite";
import { randomUUID } from "node:crypto";
import { beforeEach, expect, it } from "vitest";
import { asUser, createAuthUser, createTestDb } from "./harness";
let db: PGlite; const A = randomUUID(), B = randomUUID();
beforeEach(async () => { db = await createTestDb(); await createAuthUser(db, { id: A, email: "a@test.local" }); await createAuthUser(db, { id: B, email: "b@test.local" }); }, 60000);
const browser = (u: string, t: string) => asUser(db, u, (q) => q.query("insert into public.push_tokens (user_id, platform, token, p256dh, auth) values ($1,'web',$2,'p','a')", [u, "https://fcm.googleapis.com/fcm/send/" + t]));
const task = (u: string, due: string, m: number) => asUser(db, u, (q) => q.query("insert into public.tasks (user_id, title, due_at, remind_minutes_before) values ($1,'Pay rent',$2,$3)", [u, due, m]));
const claim = () => db.query("select * from public.claim_pushes('2026-12-27T06:00:00Z')");
it("control: A gets the reminder", async () => { await browser(A, "a"); await task(A, "2026-12-27T06:00:00Z", 0); expect((await claim()).rows).toHaveLength(1); });
it("B's odd task must not stop A's reminder", async () => { await browser(A, "a"); await task(A, "2026-12-27T06:00:00Z", 0); await browser(B, "b");
  const odd = () => task(B, "4000-01-01 00:00:00+00 BC", 2147483647);
  await expect(odd()).rejects.toThrow(/check constraint/);
  // And one that is there already doesn't matter either.
  await db.exec("alter table public.tasks drop constraint tasks_due_range, drop constraint tasks_anchor_range, drop constraint tasks_remind_range");
  await odd(); expect((await claim()).rows).toHaveLength(1); });
it("a new time zone must not give a new AI allowance", async () => {
  const zone = (z: string) => asUser(db, B, (q) => q.query("update public.profiles set timezone=$1 where id=$2", [z, B]));
  const ask = async () => (await db.query<{ ok: boolean }>("select * from public.claim_ai_request($1)", [B])).rows[0].ok;
  await zone("Pacific/Kiritimati"); for (let i = 0; i < 30; i++) await ask(); expect(await ask()).toBe(false);
  await zone("Etc/GMT+12"); expect(await ask()).toBe(false);
});
it("the demo login must refuse extra data", async () => { await db.query("update public.profiles set is_demo=true where id=$1", [A]); await expect(db.query("update auth.users set raw_user_meta_data=$2 where id=$1", [A, JSON.stringify({ x: "a".repeat(100000) })])).rejects.toThrow(); });

it("a client must not be able to set an endless repeat start", async () => {
  await expect(asUser(db, B, (q) => q.query("insert into public.tasks (user_id,title,due_at,repeat,series_anchor) values ($1,'x','2026-12-27T10:00:00Z','daily','-infinity')", [B]))).rejects.toThrow();
});
it("a time zone the apps can't read must be refused", async () => {
  await asUser(db, B, (q) => q.query("update public.profiles set timezone='America/Argentina/Buenos_Aires' where id=$1", [B]));
  expect(() => new Intl.DateTimeFormat("en", { timeZone: "XYZ5" })).toThrow();
  await expect(asUser(db, B, (q) => q.query("update public.profiles set timezone='XYZ5' where id=$1", [B]))).rejects.toThrow();
});
it("a monthly task keeps its day after a change of time only", async () => {
  await asUser(db, B, (q) => q.query("insert into public.tasks (user_id,title,due_at,repeat) values ($1,'x','2027-01-31T10:00:00Z','monthly')", [B]));
  const open = async () => (await db.query<{ id: string; d: string }>("select id, due_at::date::text as d from public.tasks where user_id=$1 and status='todo'", [B])).rows[0];
  await db.query("update public.tasks set status='done' where id=$1", [(await open()).id]);
  const feb = await open(); expect(feb.d).toBe("2027-02-28");
  await db.query("update public.tasks set due_at='2027-02-28T11:00:00Z' where id=$1", [feb.id]);
  await db.query("update public.tasks set status='done' where id=$1", [feb.id]);
  expect((await open()).d).toBe("2027-03-31");
});
it("refuses budget lines the apps can't read, and takes the usual ones", async () => {
  const save = (items: unknown) => asUser(db, B, (q) => q.query("insert into public.budget_settings (user_id, fixed_items) values ($1,$2) on conflict (user_id) do update set fixed_items = excluded.fixed_items", [B, JSON.stringify(items)]));
  await save([{ name: "Rent", amount: 18000.5, due_day: 1 }, { name: "Insurance", amount: 1000, yearly: 12000 }]);
  await save([]);
  await expect(save([{ name: "x", amount: "abc" }])).rejects.toThrow();
  await expect(save(["x"])).rejects.toThrow();
});
const rules = (u: string, n: number) => asUser(db, u, (q) => q.query("insert into public.recurring_rules (user_id, template, frequency, anchor_date, next_date) select $1, '{\"type\":\"expense\",\"amount\":1,\"title\":\"x\"}', 'daily', '2020-01-01', '2020-01-01' from generate_series(1,$2::int)", [u, n]));
it("limits repeats per account, and what one account posts in a night", async () => {
  await expect(rules(B, 201)).rejects.toThrow(/limit of 200/);
  await rules(B, 6);
  await rules(A, 1);
  const posted = async (u: string) => (await db.query<{ n: number }>("select count(*)::int as n from public.transactions where user_id=$1", [u])).rows[0].n;
  await db.query("select public.process_recurring_rules('2026-12-28')");
  expect(await posted(B)).toBe(2000);
  expect(await posted(A)).toBe(400);
  await db.query("select public.process_recurring_rules('2026-12-28')");
  expect(await posted(B)).toBe(4000); // it goes on where it stopped, and nothing twice
});
const file = (u: string, name: string, bucket = "receipts") => asUser(db, u, (q) => q.query("insert into storage.objects (bucket_id, name) values ($1,$2)", [bucket, name]));
it("takes files only in one's own folder, up to a limit, and none in the demo", async () => {
  await file(B, `${B}/a.jpg`);
  await expect(file(B, `${B}/x/a.jpg`)).rejects.toThrow();
  await expect(file(B, `${A}/a.jpg`)).rejects.toThrow();
  for (let i = 0; i < 10; i++) await file(B, `${B}/${i}.jpg`, "avatars");
  await expect(file(B, `${B}/11.jpg`, "avatars")).rejects.toThrow();
  await db.query("update public.profiles set is_demo=true where id=$1", [A]);
  await expect(file(A, `${A}/a.jpg`)).rejects.toThrow();
});
it("doesn't sign up a browser whose session was ended", async () => {
  const session = randomUUID(), add = (t: string) => asUser(db, A, async (q) => { await q.query("select set_config('test.jwt', $1, true)", [JSON.stringify({ session_id: session })]); await q.query("insert into public.push_tokens (user_id, platform, token, p256dh, auth) values ($1,'web',$2,'p','a')", [A, "https://fcm.googleapis.com/fcm/send/" + t]); });
  await expect(add("gone")).rejects.toThrow(/row-level security/);
  await db.query("insert into auth.sessions values ($1,$2)", [session, A]);
  await add("open");
});
it("lets the demo sign in, but not store anything with the sign-in", async () => {
  await db.query("update public.profiles set is_demo=true where id=$1", [A]);
  await db.query("update auth.users set raw_user_meta_data = raw_user_meta_data, email_change = '' where id=$1", [A]);
  await expect(db.query("update auth.users set email_change='x@y.z' where id=$1", [A])).rejects.toThrow();
});
it("leaves no table an account can fill without end", async () => {
  await expect(asUser(db, B, (q) => q.query("insert into public.budget_history (user_id, month, snapshot) values ($1,'2026-12-01','{}')", [B]))).rejects.toThrow(/permission denied/);
  await expect(asUser(db, B, (q) => q.query("insert into public.month_notes (user_id, month, body) values ($1,'3000-01-01','x')", [B]))).rejects.toThrow(/check constraint/);
  await expect(asUser(db, B, (q) => q.query("insert into public.payee_names (user_id, upi_id, name) select $1, 'p' || g || '@upi', 'x' from generate_series(1,5001) g", [B]))).rejects.toThrow(/limit of 5000/);
  await expect(asUser(db, B, (q) => q.query("insert into public.push_tokens (user_id, platform, token) values ($1,'android',$2)", [B, "a".repeat(1001)]))).rejects.toThrow(/check constraint/);
});
it("a browser whose session was ended can't change a sign-up either", async () => {
  await browser(A, "own");
  const session = randomUUID(), steal = () => asUser(db, A, async (q) => { await q.query("select set_config('test.jwt', $1, true)", [JSON.stringify({ session_id: session })]); return (await q.query("update public.push_tokens set token='https://fcm.googleapis.com/fcm/send/lost' where user_id=$1 returning token", [A])).rows.length; });
  expect(await steal()).toBe(0);
  await db.query("insert into auth.sessions values ($1,$2)", [session, A]);
  expect(await steal()).toBe(1);
});
it("takes the time zone GMT, which some phones report", async () => {
  await asUser(db, B, (q) => q.query("update public.profiles set timezone='GMT' where id=$1", [B]));
});
