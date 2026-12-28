import { createClient, type SupabaseClient, type SupportedStorage } from "@supabase/supabase-js";
import type { Database } from "./database.types";

export type ApiClient = SupabaseClient<Database>;

/**
 * Web passes no storage (browser localStorage + URL session detection).
 * React Native passes its own storage and gets no URL detection, and a `fetcher` that gives up in time.
 * `fromLink` says whether a sign-in in the address may be used.
 */
export function createApiClient(url: string, anonKey: string, storage?: SupportedStorage, fetcher?: typeof fetch, fromLink?: (params: Record<string, string>) => boolean): ApiClient {
  if (!url) throw new Error("createApiClient: Supabase url is required");
  if (!anonKey) throw new Error("createApiClient: Supabase anon key is required");
  return createClient<Database>(url, anonKey, {
    ...(fetcher && { global: { fetch: fetcher } }),
    auth: {
      ...(storage ? { storage } : {}),
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: fromLink ? (_url, params) => fromLink(params) : !storage,
    },
  });
}
