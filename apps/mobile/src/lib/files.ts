import { File, Paths } from "expo-file-system";

// The app's own folder: no other app can read it, and `allowBackup` is off, so it stays on this phone.
const at = (name: string) => new File(Paths.document, name);

/** What was written last. A write that was cut off leaves the one before it, or the finished new one. */
export function readJson<T>(name: string): T | null {
  for (const file of [at(name), at(`${name}.new`)]) {
    try { if (file.exists) return JSON.parse(file.textSync()) as T; } catch { /* half a file: try the other */ }
  }
  return null;
}

export function writeJson(name: string, value: unknown): void {
  const next = at(`${name}.new`), old = at(name);
  if (next.exists) next.delete();
  next.create();
  next.write(JSON.stringify(value));
  if (old.exists) old.delete();
  next.move(old);
}

export function dropFile(name: string): void {
  for (const file of [at(name), at(`${name}.new`)]) try { if (file.exists) file.delete(); } catch { /* nothing to drop */ }
}
