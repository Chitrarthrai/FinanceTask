import { PGlite, type Transaction } from "@electric-sql/pglite";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const testsDir = dirname(fileURLToPath(import.meta.url));
const migrationsDir = join(testsDir, "..", "migrations");

/**
 * Migration files the harness applies, in filename order. Files whose name
 * contains `_cron` need the hosted pg_cron extension, so they are skipped.
 */
export function migrationFiles(): string[] {
  return readdirSync(migrationsDir)
    .filter((f) => f.endsWith(".sql") && !f.includes("_cron"))
    .sort();
}

/** A fresh in-memory Postgres with the Supabase stubs and every migration applied. */
export async function createTestDb(): Promise<PGlite> {
  const db = new PGlite();
  await db.exec(readFileSync(join(testsDir, "stubs.sql"), "utf8"));
  for (const file of migrationFiles()) {
    try {
      await db.exec(readFileSync(join(migrationsDir, file), "utf8"));
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      throw new Error(`migration ${file} failed: ${message}`);
    }
  }
  return db;
}

async function withRole<T>(
  db: PGlite,
  role: "authenticated" | "anon",
  userId: string | null,
  fn: (tx: Transaction) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.query("select set_config('test.uid', $1, true)", [userId ?? ""]);
    await tx.exec(`set local role ${role}`);
    return fn(tx);
  });
}

/**
 * Runs `fn` in one transaction as the `authenticated` role with `auth.uid()`
 * returning `userId`. The transaction commits if `fn` resolves and rolls back
 * if it throws (the error is rethrown).
 */
export function asUser<T>(
  db: PGlite,
  userId: string,
  fn: (tx: Transaction) => Promise<T>,
): Promise<T> {
  return withRole(db, "authenticated", userId, fn);
}

/** Like asUser, but as the signed-out `anon` role (`auth.uid()` is null). */
export function asAnon<T>(db: PGlite, fn: (tx: Transaction) => Promise<T>): Promise<T> {
  return withRole(db, "anon", null, fn);
}

/** Inserts a row into the stubbed auth.users, as Supabase Auth would on sign-up. */
export async function createAuthUser(
  db: PGlite,
  user: { id: string; email: string },
): Promise<void> {
  await db.query("insert into auth.users (id, email) values ($1, $2)", [user.id, user.email]);
}
