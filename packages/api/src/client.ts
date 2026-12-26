import { createClient, type SupabaseClient, type SupportedStorage } from "@supabase/supabase-js";
import type { Database } from "./database.types";

export type ApiClient = SupabaseClient<Database>;

/**
 * Web passes no storage (browser localStorage + URL session detection).
 * React Native passes its own storage and gets no URL detection, and a `fetcher` that gives up in time.
 */
export function createApiClient(url: string, anonKey: string, storage?: SupportedStorage, fetcher?: typeof fetch): ApiClient {
  if (!url) throw new Error("createApiClient: Supabase url is required");
  if (!anonKey) throw new Error("createApiClient: Supabase anon key is required");
  return createClient<Database>(url, anonKey, {
    ...(fetcher && { global: { fetch: fetcher } }),
    auth: {
      ...(storage ? { storage } : {}),
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: !storage,
    },
  });
}
