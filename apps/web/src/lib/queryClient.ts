import { onlineManager, QueryClient } from "@tanstack/react-query";

const status = (e: Error) => Number((e as { status?: unknown }).status);

// It assumes a connection until told otherwise, and would miss the first one of a page opened offline.
onlineManager.setOnline(navigator.onLine);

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
