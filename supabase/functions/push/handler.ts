// Sends what claim_pushes() finds to the browsers it is for. Plain TypeScript,
// so the tests run it as it is; index.ts connects it to Supabase.

export interface Push { user_id: string; key: string; kind: "task" | "limit"; title: string; body: string; token: string; p256dh: string; auth: string }
export interface Deps {
  /** Only the database's own schedule knows the key. */
  isKey(key: string): Promise<boolean>;
  claim(): Promise<Push[]>;
  /** The push service's answer. */
  send(p: Pick<Push, "token" | "p256dh" | "auth">, message: string): Promise<number>;
  /** This browser doesn't want messages any more. */
  forget(token: string): Promise<void>;
  /** Someone signed in, also the demo account. */
  isUser(token: string): Promise<boolean>;
  /** Runs it after the answer has gone out. */
  later(work: () => Promise<void>): void;
  /** Not sent: the next minute may try again. */
  giveBack(user: string, key: string): Promise<void>;
}

const CORS = { "access-control-allow-origin": "*", "access-control-allow-headers": "authorization, x-client-info, apikey, content-type", "access-control-allow-methods": "POST, OPTIONS" };
/** The same addresses as push_tokens_web_check allows. */
const SERVICE = /^https:\/\/(fcm\.googleapis\.com|([a-z0-9-]+\.)*(push\.services\.mozilla\.com|notify\.windows\.com|push\.apple\.com))\//;
const short = (v: unknown, max: number): v is string => typeof v === "string" && v.length > 0 && v.length <= max;

/** "Send a test notification": to the browser that asks, always with the same words, and nothing is kept. So it is safe on the shared demo account. */
async function test(req: Request, deps: Deps): Promise<Response> {
  const answer = (status: number, body: object) => Response.json(body, { status, headers: CORS });
  const token = req.headers.get("authorization")?.replace(/^Bearer /i, "");
  if (!token || !(await deps.isUser(token))) return answer(401, { error: "Not signed in" });
  const s = (await req.json().catch(() => null))?.browser;
  if (!short(s?.endpoint, 1000) || !SERVICE.test(s.endpoint) || !short(s.keys?.p256dh, 200) || !short(s.keys?.auth, 100)) return answer(400, { error: "Not a browser's address" });
  const message = JSON.stringify({ title: "Notifications work", body: "This is how FinanceTask reaches you when it is closed.", tag: "test", to: "/", always: true });
  deps.later(async () => { await deps.send({ token: s.endpoint, p256dh: s.keys.p256dh, auth: s.keys.auth }, message); });
  return answer(202, { ok: true });
}

export async function handle(req: Request, deps: Deps): Promise<Response> {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method === "POST" && req.headers.has("authorization")) return test(req, deps);
  const key = req.headers.get("x-push-key");
  if (req.method !== "POST" || !key || !(await deps.isKey(key))) return new Response("Not allowed", { status: 401 });
  const list = await deps.claim();
  const results = await Promise.all(list.map(async (p) => {
    const message = JSON.stringify({ title: p.title.slice(0, 200), body: p.body, tag: p.key, to: p.kind === "task" ? "/tasks" : "/categories" });
    let status = 0;
    try { status = await deps.send(p, message); } catch { /* no answer */ }
    if (status === 404 || status === 410) await deps.forget(p.token);
    return { p, ok: status >= 200 && status < 300, again: status === 0 || status === 429 || status >= 500 };
  }));
  // If one of someone's browsers has it, it isn't sent again: twice on one is worse than missing on another.
  const reached = new Set(results.filter((r) => r.ok).map((r) => `${r.p.user_id} ${r.p.key}`));
  const again = new Map(results.filter((r) => r.again && !reached.has(`${r.p.user_id} ${r.p.key}`)).map((r) => [`${r.p.user_id} ${r.p.key}`, r.p]));
  for (const p of again.values()) await deps.giveBack(p.user_id, p.key);
  return Response.json({ sent: results.filter((r) => r.ok).length, failed: results.filter((r) => !r.ok).length });
}
