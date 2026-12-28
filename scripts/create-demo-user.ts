/**
 * Creates (or re-seeds) the demo account demo@financetask.app.
 *
 * Usage (owner only; needs the service role key, never commit it):
 *   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... DEMO_PASSWORD=... \
 *     npx tsx scripts/create-demo-user.ts
 *
 * seed_demo_data() marks the profile is_demo itself, so this script does not.
 * The guard_demo_user trigger blocks password changes on a demo user, so an
 * existing account keeps its original password.
 */
import { pathToFileURL } from "node:url";
import { createClient } from "@supabase/supabase-js";
import { toLocalDate } from "@financetask/core";

export const DEMO_EMAIL = "demo@financetask.app";
export const DEMO_TIME_ZONE = "Asia/Kolkata";

interface ApiError {
  message: string;
  status?: number;
  code?: string;
}

/** The slice of the supabase-js client this script uses (lets tests pass a fake). */
export interface DemoClient {
  auth: {
    admin: {
      createUser(attrs: {
        email: string;
        password: string;
        email_confirm: boolean;
      }): Promise<{ data: { user: { id: string } | null }; error: ApiError | null }>;
      listUsers(params?: {
        page?: number;
        perPage?: number;
      }): Promise<{ data: { users: { id: string; email?: string }[] }; error: ApiError | null }>;
    };
  };
  rpc(
    fn: "seed_demo_data",
    args: { p_user: string; p_today: string },
  ): PromiseLike<{ error: ApiError | null }>;
}

export interface DemoInput {
  email: string;
  password: string;
  /** Today's LocalDate (YYYY-MM-DD) in Asia/Kolkata. */
  today: string;
}

export interface DemoResult {
  id: string;
  created: boolean;
}

const PAGE_SIZE = 200;
const MAX_PAGES = 50;

function isAlreadyRegistered(error: ApiError): boolean {
  // Not a bare 422: weak_password and other validation errors are 422 too.
  return (
    error.code === "email_exists" ||
    error.code === "user_already_exists" ||
    /already (been )?registered/i.test(error.message)
  );
}

async function findUserIdByEmail(client: DemoClient, email: string): Promise<string | null> {
  const wanted = email.toLowerCase();
  for (let page = 1; page <= MAX_PAGES; page++) {
    const { data, error } = await client.auth.admin.listUsers({ page, perPage: PAGE_SIZE });
    if (error) throw new Error(`listUsers failed: ${error.message}`);
    const hit = data.users.find((u) => u.email?.toLowerCase() === wanted);
    if (hit) return hit.id;
    if (data.users.length === 0) return null;
  }
  return null;
}

export async function createDemoUser(client: DemoClient, input: DemoInput): Promise<DemoResult> {
  const { data, error } = await client.auth.admin.createUser({
    email: input.email,
    password: input.password,
    email_confirm: true,
  });

  let id: string;
  let created: boolean;
  if (error) {
    if (!isAlreadyRegistered(error)) throw new Error(`createUser failed: ${error.message}`);
    const existing = await findUserIdByEmail(client, input.email);
    if (!existing) {
      throw new Error(
        `createUser reported ${input.email} as existing (${error.message}), but it was not found by listUsers`,
      );
    }
    id = existing;
    created = false;
  } else if (data.user) {
    id = data.user.id;
    created = true;
  } else {
    throw new Error("createUser returned no user and no error");
  }

  const seed = await client.rpc("seed_demo_data", { p_user: id, p_today: input.today });
  if (seed.error) throw new Error(`seed_demo_data failed: ${seed.error.message}`);
  return { id, created };
}

export interface DemoEnv {
  url: string;
  serviceRoleKey: string;
  password: string;
}

/** Reads required variables; the error names missing ones and never echoes values. */
export function readEnv(env: Record<string, string | undefined>): DemoEnv {
  const names = ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "DEMO_PASSWORD"] as const;
  const missing = names.filter((n) => !env[n]?.trim());
  if (missing.length > 0) {
    throw new Error(`Missing required environment variable(s): ${missing.join(", ")}`);
  }
  return {
    url: env.SUPABASE_URL as string,
    serviceRoleKey: env.SUPABASE_SERVICE_ROLE_KEY as string,
    password: env.DEMO_PASSWORD as string,
  };
}

async function main(): Promise<void> {
  const env = readEnv(process.env);
  const client = createClient(env.url, env.serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const today = toLocalDate(new Date(), DEMO_TIME_ZONE);
  const result = await createDemoUser(client as unknown as DemoClient, {
    email: DEMO_EMAIL,
    password: env.password,
    today,
  });
  if (!result.created) {
    console.log("Demo user already existed: its demo data was reset by the re-seed; its password was left unchanged.");
  }
  console.log(`Demo user id: ${result.id}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e: unknown) => {
    console.error(e instanceof Error ? e.message : "create-demo-user failed");
    process.exit(1);
  });
}
