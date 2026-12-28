import { beforeEach, expect, it, vi } from "vitest";

const { save, sendTest } = vi.hoisted(() => ({ save: vi.fn(), sendTest: vi.fn() }));
vi.mock("@financetask/api", () => ({ savePushBrowser: save, sendTestPush: sendTest }));
vi.mock("./notices", () => ({ permission: () => allowed }));
vi.mock("./keepSignedIn", () => ({ untilClosed: () => closes }));
import { startPush, stopPush, testPush } from "./push";

let closes = false, allowed = "granted", kept: { toJSON: () => object; unsubscribe: () => Promise<void> } | null = null, made = 0;
const subscribe = vi.fn(async () => { const endpoint = `e${++made}`; kept = { toJSON: () => ({ endpoint }), unsubscribe: async () => { kept = null; } }; return kept; });
beforeEach(() => {
  closes = false; allowed = "granted"; kept = null; made = 0; save.mockReset(); subscribe.mockClear();
  Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: { getRegistration: async () => ({ pushManager: { getSubscription: async () => kept, subscribe } }) } });
});
const client = {} as never;

it("signs this browser up only once notifications are allowed, and stops after signing out", async () => {
  allowed = "default";
  expect(await startPush(client)).toBe(false);
  expect(subscribe).not.toHaveBeenCalled();
  allowed = "granted"; save.mockResolvedValue(true);
  expect(await startPush(client)).toBe(true);
  await startPush(client);
  expect(subscribe).toHaveBeenCalledTimes(1);
  await stopPush();
  expect(kept).toBeNull();
});
it("a sign-in that ends with the window gets nothing afterwards", async () => {
  save.mockResolvedValue(true);
  await startPush(client);
  closes = true;
  expect(await startPush(client)).toBe(false);
  expect(kept).toBeNull();
  await expect(testPush(client)).rejects.toThrow("Keep me signed in");
});
it("takes a new address when the old one belongs to another account", async () => {
  save.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
  expect(await startPush(client)).toBe(true);
  expect(save.mock.calls.map((c) => c[1])).toEqual([{ endpoint: "e1" }, { endpoint: "e2" }]);
});
it("says no when the browser can't do it", async () => {
  subscribe.mockRejectedValueOnce(new Error("blocked"));
  expect(await startPush(client)).toBe(false);
});
it("sends a test to this browser without keeping it, as the demo needs", async () => {
  await testPush(client);
  expect(sendTest).toHaveBeenCalledWith(client, { endpoint: "e1" });
  expect(save).not.toHaveBeenCalled();
});
