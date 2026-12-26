import { afterEach, expect, it, vi } from "vitest";

afterEach(() => { vi.restoreAllMocks(); vi.resetModules(); });

it("a page opened offline loads again once there is a connection", async () => {
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
  vi.resetModules();
  const { queryClient } = await import("./queryClient");
  const { onlineManager, QueryObserver } = await import("@tanstack/react-query");
  queryClient.mount();
  let online = false;
  const queryFn = vi.fn(async () => { if (!online) throw new TypeError("Failed to fetch"); return "loaded"; });
  const observer = new QueryObserver(queryClient, { queryKey: ["reconnect"], queryFn });
  const stop = observer.subscribe(() => {});
  try {
    await vi.waitFor(() => expect(observer.getCurrentResult().isError).toBe(true));
    online = true;
    window.dispatchEvent(new Event("online"));
    await vi.waitFor(() => expect(observer.getCurrentResult().data).toBe("loaded"));
  } finally { stop(); queryClient.unmount(); queryClient.clear(); onlineManager.setOnline(true); }
});
