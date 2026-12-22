import * as SecureStore from "expo-secure-store";

// SecureStore rejects values over 2048 bytes on some devices and a Supabase session
// is often larger, so values are split. UTF-8 needs at most 3 bytes per UTF-16 unit.
const CHUNK = 600;

const chunkCount = async (key: string) => Number((await SecureStore.getItemAsync(key)) ?? 0);

async function removeItem(key: string): Promise<void> {
  const n = await chunkCount(key);
  await SecureStore.deleteItemAsync(key);
  for (let i = 0; i < n; i++) await SecureStore.deleteItemAsync(`${key}.${i}`);
}

/** Storage adapter for supabase-js: `key` holds the chunk count, `key.N` the chunks. */
export const secureStorage = {
  async getItem(key: string): Promise<string | null> {
    const n = await chunkCount(key);
    if (n === 0) return null;
    const parts = await Promise.all(Array.from({ length: n }, (_, i) => SecureStore.getItemAsync(`${key}.${i}`)));
    return parts.some((p) => p === null) ? null : parts.join("");
  },
  async setItem(key: string, value: string): Promise<void> {
    await removeItem(key);
    const n = Math.ceil(value.length / CHUNK);
    for (let i = 0; i < n; i++) await SecureStore.setItemAsync(`${key}.${i}`, value.slice(i * CHUNK, (i + 1) * CHUNK));
    // Written last, so an interrupted write reads as "signed out", never as a broken session.
    await SecureStore.setItemAsync(key, String(n));
  },
  removeItem,
};
