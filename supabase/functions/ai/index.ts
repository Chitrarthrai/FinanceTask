// Deno entry point. Needs the secret GEMINI_API_KEY; GEMINI_MODEL is optional.
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are there by themselves.
import { createClient } from "npm:@supabase/supabase-js@2.121.0";
import { handle } from "./handler.ts";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false, autoRefreshToken: false } });
const key = Deno.env.get("GEMINI_API_KEY");
const model = Deno.env.get("GEMINI_MODEL") ?? "gemini-3.5-flash-lite";

Deno.serve((req) => handle(req, {
  whoIs: async (token) => (await db.auth.getUser(token)).data.user?.id ?? null,
  claim: async (user) => {
    const { data, error } = await db.rpc("claim_ai_request", { p_user: user }).single();
    if (error) throw new Error(error.message);
    return data as { used: number; allowed: number; ok: boolean };
  },
  giveBack: async (user) => { await db.rpc("return_ai_request", { p_user: user }); },
  gemini: key ? (body) => fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: "POST", headers: { "content-type": "application/json", "x-goog-api-key": key }, body: JSON.stringify(body), signal: AbortSignal.timeout(40_000),
  }) : null,
}));
