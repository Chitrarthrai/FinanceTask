import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { ApiClient } from "./client";
import { ApiError } from "./errors";
import { useApiClient } from "./hooks";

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
        return prev.status === "signedIn" && prev.userId === userId ? prev : { status: "signedIn", userId };
      });
    });
    return () => data.subscription.unsubscribe();
  }, [client, qc]);

  return session;
}

export async function signIn(client: ApiClient, email: string, password: string): Promise<void> {
  const { error } = await client.auth.signInWithPassword({ email, password });
  if (error) throw new ApiError(error.message, { code: error.code, status: error.status });
}

/** This device only: the default "global" scope would sign every other demo visitor out too. */
export async function signOut(client: ApiClient): Promise<void> {
  const { error } = await client.auth.signOut({ scope: "local" });
  if (error) throw new ApiError(error.message, { code: error.code, status: error.status });
}
