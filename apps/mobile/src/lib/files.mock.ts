/** Files in memory, for the tests. */
export const mockFiles = new Map<string, string>();
export const Paths = { document: "doc" };
export class File {
  uri: string;
  constructor(...parts: string[]) { this.uri = parts.join("/"); }
  get exists() { return mockFiles.has(this.uri); }
  create() { mockFiles.set(this.uri, ""); }
  write(text: string) { mockFiles.set(this.uri, text); }
  textSync() { const t = mockFiles.get(this.uri); if (t === undefined) throw new Error("no such file"); return t; }
  delete() { mockFiles.delete(this.uri); }
  move(to: File) { mockFiles.set(to.uri, this.textSync()); mockFiles.delete(this.uri); this.uri = to.uri; }
}
