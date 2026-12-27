import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { ApiClient } from "./client";
import { ApiError } from "./errors";
import { useApiClient } from "./hooks";
import { forgetBrowsers } from "./queries/account";

export type Session = { status: "loading" } | { status: "signedOut" } | { status: "signedIn"; userId: string };

/** Follows the auth state. Cached data is dropped when the user changes, so one user never sees another's. */
export function useSession(): Session {
  const client = useApiClient();
  const qc = useQueryClient();
  const [session, setSession] = useState<Session>({ status: "loading" });
  const lastUser = useRef<string | null>(null);

  useEffect(() => {
    // supabase-js emits INITIAL_SESSION on subscribe, so no separate getSession call is needed.
    const { data } = client.auth.onAuthStateChange((_event, s) => {
      const userId = s?.user.id ?? null;
      if (lastUser.current !== null && lastUser.current !== userId) qc.clear();
      lastUser.current = userId;
      setSession((prev) => {
        if (userId === null) return { status: "signedOut" };
        asked = false;
        return prev.status === "signedIn" && prev.userId === userId ? prev : { status: "signedIn", userId };
      });
    });
    return () => data.subscription.unsubscribe();
  }, [client, qc]);

  return session;
}

/**
 * supabase-js answers with a failed renewal for a minute after it, without asking the server again. Call this when
 * there is reason to think it would work now. It has no public way to do so; renewal.test.ts fails if this stops working.
 */
export function allowRenewal(client: ApiClient): void {
  (client.auth as unknown as { lastRefreshFailure: unknown }).lastRefreshFailure = null;
}

export async function signIn(client: ApiClient, email: string, password: string): Promise<void> {
  const { error } = await client.auth.signInWithPassword({ email, password });
  if (error) throw new ApiError(error.message, { code: error.code, status: error.status });
}

let asked = false;
/** False when the sign-in simply ended: another tab signed out, or it was revoked. */
export const signedOutOnPurpose = () => asked;

/** This device only: the default "global" scope would sign every other demo visitor out too. */
export async function signOut(client: ApiClient): Promise<void> {
  asked = true;
  const { error } = await client.auth.signOut({ scope: "local" });
  if (error) throw new ApiError(error.message, { code: error.code, status: error.status });
}

/** Returns true when signed in at once, false when the address must be confirmed by email first. */
export async function signUp(client: ApiClient, email: string, password: string, redirectTo?: string): Promise<boolean> {
  const { data, error } = await client.auth.signUp({ email, password, options: { emailRedirectTo: redirectTo } });
  if (error) throw new ApiError(error.message, { code: error.code, status: error.status });
  return data.session !== null;
}

/** Sends the link that confirms a new account once more. */
export async function resendConfirmation(client: ApiClient, email: string, redirectTo?: string): Promise<void> {
  const { error } = await client.auth.resend({ type: "signup", email, options: { emailRedirectTo: redirectTo } });
  if (error) throw new ApiError(error.message, { code: error.code, status: error.status });
}

export async function requestPasswordReset(client: ApiClient, email: string, redirectTo: string): Promise<void> {
  const { error } = await client.auth.resetPasswordForEmail(email, { redirectTo });
  if (error) throw new ApiError(error.message, { code: error.code, status: error.status });
}

export async function updatePassword(client: ApiClient, password: string): Promise<void> {
  const { error } = await client.auth.updateUser({ password });
  if (error) throw new ApiError(error.message, { code: error.code, status: error.status });
  await forgetBrowsers(client).catch(() => undefined); // the password has changed: that is what is reported
}
