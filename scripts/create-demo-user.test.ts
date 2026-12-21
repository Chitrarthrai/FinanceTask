import { describe, expect, it } from "vitest";
import { createDemoUser, readEnv, type DemoClient } from "./create-demo-user";

const SECRET_KEY = "service-role-SECRET-key-123";
const PASSWORD = "p@ssw0rd-SECRET-456";

interface FakeOpts {
  createError?: { message: string; status?: number; code?: string } | null;
  users?: { id: string; email?: string }[];
  rpcError?: { message: string } | null;
}

function fakeClient(opts: FakeOpts = {}) {
  const calls = { create: [] as unknown[], list: [] as unknown[], rpc: [] as unknown[] };
  const client: DemoClient = {
    auth: {
      admin: {
        createUser: async (attrs) => {
          calls.create.push(attrs);
          return opts.createError
            ? { data: { user: null }, error: opts.createError }
            : { data: { user: { id: "new-id" } }, error: null };
        },
        listUsers: async (params) => {
          calls.list.push(params);
          const page = params?.page ?? 1;
          const all = opts.users ?? [];
          const perPage = params?.perPage ?? 50;
          const slice = all.slice((page - 1) * perPage, page * perPage);
          return { data: { users: slice }, error: null };
        },
      },
    },
    rpc: async (fn, args) => {
      calls.rpc.push({ fn, args });
      return { error: opts.rpcError ?? null };
    },
  };
  return { client, calls };
}

const input = { email: "demo@financetask.app", password: PASSWORD, today: "2026-12-21" };

describe("createDemoUser", () => {
  it("creates a new confirmed user and seeds it", async () => {
    const { client, calls } = fakeClient();
    const res = await createDemoUser(client, input);
    expect(res).toEqual({ id: "new-id", created: true });
    expect(calls.create).toEqual([
      { email: "demo@financetask.app", password: PASSWORD, email_confirm: true },
    ]);
    expect(calls.rpc).toEqual([
      { fn: "seed_demo_data", args: { p_user: "new-id", p_today: "2026-12-21" } },
    ]);
  });

  it("re-seeds the existing user (email match is case-insensitive)", async () => {
    const { client, calls } = fakeClient({
      createError: { message: "A user with this email address has already been registered", status: 422, code: "email_exists" },
      users: [
        { id: "a", email: "a@x.com" },
        { id: "b", email: "b@x.com" },
        { id: "existing-id", email: "Demo@FinanceTask.app" },
      ],
    });
    const res = await createDemoUser(client, input);
    expect(res).toEqual({ id: "existing-id", created: false });
    expect(calls.list).toHaveLength(1);
    expect(calls.rpc).toEqual([
      { fn: "seed_demo_data", args: { p_user: "existing-id", p_today: "2026-12-21" } },
    ]);
  });

  it("fails if the user is reported existing but cannot be found", async () => {
    const { client } = fakeClient({ createError: { message: "already registered", status: 422 }, users: [] });
    await expect(createDemoUser(client, input)).rejects.toThrow(/already registered.*not found/i);
  });

  it("does not treat a 422 weak_password as a duplicate", async () => {
    const { client, calls } = fakeClient({
      createError: { message: "Password should be at least 6 characters", status: 422, code: "weak_password" },
    });
    await expect(createDemoUser(client, input)).rejects.toThrow(
      "createUser failed: Password should be at least 6 characters",
    );
    expect(calls.list).toHaveLength(0);
    expect(calls.rpc).toHaveLength(0);
  });

  it("recognises duplicates by code", async () => {
    const { client } = fakeClient({
      createError: { message: "x", status: 422, code: "user_already_exists" },
      users: [{ id: "u1", email: "demo@financetask.app" }],
    });
    expect(await createDemoUser(client, input)).toEqual({ id: "u1", created: false });
  });

  it("finds the user on page 2 when perPage is honoured", async () => {
    const users = Array.from({ length: 250 }, (_, i) => ({ id: `u${i}`, email: `u${i}@x.com` }));
    users.push({ id: "demo-id", email: "demo@financetask.app" });
    const { client, calls } = fakeClient({ createError: { message: "already registered" }, users });
    expect(await createDemoUser(client, input)).toEqual({ id: "demo-id", created: false });
    expect(calls.list).toHaveLength(2);
  });

  it("never puts the password in a thrown message", async () => {
    const cases: FakeOpts[] = [
      { createError: { message: "boom", status: 500 } },
      { createError: { message: "already registered" }, users: [] },
      { rpcError: { message: "seed exploded" } },
    ];
    for (const c of cases) {
      const { client } = fakeClient(c);
      const err = await createDemoUser(client, input).catch((e: Error) => e);
      expect((err as Error).message).not.toContain(PASSWORD);
    }
  });

  it("surfaces other createUser errors without seeding", async () => {
    const { client, calls } = fakeClient({ createError: { message: "boom", status: 500 } });
    await expect(createDemoUser(client, input)).rejects.toThrow(/boom/);
    expect(calls.rpc).toHaveLength(0);
  });

  it("surfaces a seed RPC error", async () => {
    const { client } = fakeClient({ rpcError: { message: "seed exploded" } });
    await expect(createDemoUser(client, input)).rejects.toThrow(/seed exploded/);
  });
});

describe("readEnv", () => {
  it("returns values when all are set", () => {
    expect(
      readEnv({ SUPABASE_URL: "https://x.supabase.co", SUPABASE_SERVICE_ROLE_KEY: SECRET_KEY, DEMO_PASSWORD: PASSWORD }),
    ).toEqual({ url: "https://x.supabase.co", serviceRoleKey: SECRET_KEY, password: PASSWORD });
  });

  it("names every missing variable and leaks no values", () => {
    let message = "";
    try {
      readEnv({ SUPABASE_SERVICE_ROLE_KEY: SECRET_KEY });
    } catch (e) {
      message = (e as Error).message;
    }
    expect(message).toContain("SUPABASE_URL");
    expect(message).toContain("DEMO_PASSWORD");
    expect(message).not.toContain("SUPABASE_SERVICE_ROLE_KEY");
    expect(message).not.toContain(SECRET_KEY);
  });

  it("treats blank values as missing", () => {
    expect(() =>
      readEnv({ SUPABASE_URL: "  ", SUPABASE_SERVICE_ROLE_KEY: SECRET_KEY, DEMO_PASSWORD: PASSWORD }),
    ).toThrow(/SUPABASE_URL/);
  });
});
