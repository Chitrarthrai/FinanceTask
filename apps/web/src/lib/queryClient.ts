import { QueryClient } from "@tanstack/react-query";

const status = (e: Error) => Number((e as { status?: unknown }).status);

/**
 * Nothing waits silently while offline: a save or a load fails and says so, instead of looking busy for ever.
 * supabase-js already repeats a load when the connection drops, so only server failures get another try here.
 */
export const queryClient = new QueryClient({
  defaultOptions: {
    mutations: { networkMode: "always" },
    queries: { networkMode: "always", refetchOnReconnect: true, retry: (failures, e) => failures < 1 && status(e) >= 500 },
  },
});
