import { secureStorage } from "./secureStorage";

const mockStore = new Map<string, string>();
jest.mock("expo-secure-store", () => ({
  getItemAsync: jest.fn(async (k: string) => mockStore.get(k) ?? null),
  setItemAsync: jest.fn(async (k: string, v: string) => {
    if (new TextEncoder().encode(v).length > 2048) throw new Error("too large");
    mockStore.set(k, v);
  }),
  deleteItemAsync: jest.fn(async (k: string) => void mockStore.delete(k)),
}));

beforeEach(() => mockStore.clear());

describe("secureStorage", () => {
  it("round-trips a session larger than SecureStore's 2048-byte limit", async () => {
    const big = "₹".repeat(5000);
    await secureStorage.setItem("s", big);
    expect(await secureStorage.getItem("s")).toBe(big);
  });
  it("leaves nothing behind when a shorter value replaces it, or on remove", async () => {
    await secureStorage.setItem("s", "x".repeat(5000));
    await secureStorage.setItem("s", "short");
    expect(await secureStorage.getItem("s")).toBe("short");
    expect(mockStore.size).toBe(2);
    await secureStorage.removeItem("s");
    expect(mockStore.size).toBe(0);
    expect(await secureStorage.getItem("s")).toBeNull();
  });
  it("treats a half-written value as signed out", async () => {
    await secureStorage.setItem("s", "x".repeat(2000));
    mockStore.delete("s.1");
    expect(await secureStorage.getItem("s")).toBeNull();
  });
  it("never shows a reader a half-replaced value", async () => {
    await secureStorage.setItem("s", "a".repeat(2000));
    const write = secureStorage.setItem("s", "b".repeat(2000));
    const read = secureStorage.getItem("s");
    await write;
    expect(await read).toBe("b".repeat(2000));
  });
  it("keeps working after a failed write", async () => {
    const { setItemAsync } = jest.requireMock("expo-secure-store");
    setItemAsync.mockRejectedValueOnce(new Error("keystore busy"));
    await expect(secureStorage.setItem("s", "x")).rejects.toThrow("keystore busy");
    await secureStorage.setItem("s", "y");
    expect(await secureStorage.getItem("s")).toBe("y");
  });
});
