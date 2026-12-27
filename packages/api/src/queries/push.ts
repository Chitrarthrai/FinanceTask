import type { ApiClient } from "../client";
import { unwrap } from "../errors";

/** Keeps a browser that wants reminders while the page is closed, as PushSubscription.toJSON() gives it. False: its address still belongs to another account. */
export async function savePushBrowser(client: ApiClient, s: { endpoint?: string; keys?: Record<string, string> }): Promise<boolean> {
  const user = (await client.auth.getSession()).data.session?.user.id;
  if (!user || !s.endpoint || !s.keys?.p256dh || !s.keys.auth) throw new Error("This browser gave no address to send to.");
  unwrap(await client.from("push_tokens").upsert({ token: s.endpoint, user_id: user, platform: "web", p256dh: s.keys.p256dh, auth: s.keys.auth }, { onConflict: "token", ignoreDuplicates: true }).select("token"));
  // The database shows only your own rows.
  return unwrap(await client.from("push_tokens").select("token").eq("token", s.endpoint)).length > 0;
}

/** Sends this browser one real message about ten seconds from now. Works for the demo account too; nothing is kept. */
export async function sendTestPush(client: ApiClient, browser: object): Promise<void> {
  const { error } = await client.functions.invoke("push", { body: { browser } });
  if (error) throw error;
}
