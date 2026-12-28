// Deno entry point. Needs the secrets PUSH_PUBLIC_KEY and PUSH_PRIVATE_KEY; the
// public one is also in apps/web/src/lib/push.ts.
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are there by themselves.
import { createClient } from "npm:@supabase/supabase-js@2.121.0";
import webpush from "npm:web-push@3.6.7";
import { handle, type Push } from "./handler.ts";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false, autoRefreshToken: false } });
const vapidDetails = { subject: "https://finance-task-ten.vercel.app", publicKey: Deno.env.get("PUSH_PUBLIC_KEY")!, privateKey: Deno.env.get("PUSH_PRIVATE_KEY")! };

declare const EdgeRuntime: { waitUntil(work: Promise<unknown>): void };
/** Time to close the page after asking for a test. */
const WAIT = 10_000;

Deno.serve((req) => handle(req, {
  isKey: async (key) => (await db.rpc("is_push_key", { p_key: key })).data === true,
  isUser: async (token) => Boolean((await db.auth.getUser(token)).data.user),
  later: (work) => EdgeRuntime.waitUntil(new Promise((r) => setTimeout(r, WAIT)).then(work).catch((e) => console.error("test", String(e)))),
  claim: async () => {
    const { data, error } = await db.rpc("claim_pushes");
    if (error) throw new Error(error.message);
    return data as Push[];
  },
  send: async (p, message) => {
    const r = webpush.generateRequestDetails({ endpoint: p.token, keys: { p256dh: p.p256dh, auth: p.auth } }, message, { vapidDetails, TTL: 3600, urgency: "high" });
    const answer = await fetch(r.endpoint, { method: "POST", headers: r.headers as Record<string, string>, body: r.body, redirect: "manual", signal: AbortSignal.timeout(10_000) });
    if (!answer.ok) console.error("push service", answer.status, (await answer.text()).slice(0, 200));
    return answer.status;
  },
  forget: async (token) => { await db.from("push_tokens").delete().eq("token", token); },
  giveBack: async (user, key) => { await db.from("push_sent").delete().eq("user_id", user).eq("key", key); },
}));
