import * as SecureStore from "expo-secure-store";

// SecureStore rejects values over 2048 bytes on some devices and a Supabase session
// is often larger, so values are split. UTF-8 needs at most 3 bytes per UTF-16 unit.
const CHUNK = 600;

const chunkCount = async (key: string) => Number((await SecureStore.getItemAsync(key)) ?? 0);

async function remove(key: string): Promise<void> {
  const n = await chunkCount(key);
  await SecureStore.deleteItemAsync(key);
  for (let i = 0; i < n; i++) await SecureStore.deleteItemAsync(`${key}.${i}`);
}

// One operation at a time: a token refresh rewrites the chunks while queries read
// them, and a half-replaced value would look like "signed out".
let queue: Promise<unknown> = Promise.resolve();
function inOrder<T>(op: () => Promise<T>): Promise<T> {
  const result = queue.then(op);
  queue = result.catch(() => undefined);
  return result;
}

async function get(key: string): Promise<string | null> {
  const n = await chunkCount(key);
  if (n === 0) return null;
  const parts = await Promise.all(Array.from({ length: n }, (_, i) => SecureStore.getItemAsync(`${key}.${i}`)));
  return parts.some((p) => p === null) ? null : parts.join("");
}

async function set(key: string, value: string): Promise<void> {
  await remove(key);
  const n = Math.ceil(value.length / CHUNK);
  for (let i = 0; i < n; i++) await SecureStore.setItemAsync(`${key}.${i}`, value.slice(i * CHUNK, (i + 1) * CHUNK));
  // Written last, so an interrupted write reads as "signed out", never as a broken session.
  await SecureStore.setItemAsync(key, String(n));
}

/** Storage adapter for supabase-js: `key` holds the chunk count, `key.N` the chunks. */
export const secureStorage = {
  getItem: (key: string) => inOrder(() => get(key)),
  setItem: (key: string, value: string) => inOrder(() => set(key, value)),
  removeItem: (key: string) => inOrder(() => remove(key)),
};
