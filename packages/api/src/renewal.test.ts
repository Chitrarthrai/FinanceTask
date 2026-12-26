import { createClient } from "@supabase/supabase-js";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { ApiClient } from "./client";
import { allowRenewal } from "./session";

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

// The real supabase-js, because this is about what it remembers.
it("a sign-in that couldn't be renewed offline is renewed as soon as there is a connection", async () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  const user = { id: "u1", aud: "authenticated", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" };
  const store = new Map([["s", JSON.stringify({ access_token: "old", refresh_token: "r1", token_type: "bearer", expires_in: 3600, expires_at: 1000, user })]]);
  let online = false;
  const fetch = vi.fn(async () => {
    if (!online) throw new TypeError("Failed to fetch");
    return new Response(JSON.stringify({ access_token: "new", refresh_token: "r2", token_type: "bearer", expires_in: 3600, user }), { status: 200, headers: { "Content-Type": "application/json" } });
  });
  const client = createClient("http://localhost", "anon", {
    auth: { storageKey: "s", autoRefreshToken: false, detectSessionInUrl: false, storage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => void store.set(k, v), removeItem: (k) => void store.delete(k) } },
    global: { fetch },
  }) as unknown as ApiClient;

  const failed = client.auth.getSession();
  await vi.advanceTimersByTimeAsync(30_000);
  expect((await failed).data.session).toBeNull();

  online = true;
  allowRenewal(client);
  expect((await client.auth.getSession()).data.session?.access_token).toBe("new");
});
