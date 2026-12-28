import type { PostgrestError } from "@supabase/supabase-js";

export class ApiError extends Error {
  code?: string;
  status?: number;
  /** The message was written for people, not by the server. */
  plain?: boolean;
  constructor(message: string, opts: { code?: string; status?: number; plain?: boolean } = {}) {
    super(message);
    this.name = "ApiError";
    this.code = opts.code;
    this.status = opts.status;
    this.plain = opts.plain;
  }
}

/** The server said no, so nothing was saved. Without an answer, or with one from a server in trouble, that isn't known. */
export const refused = (e: unknown): boolean => { const { status = 0, code } = (e ?? {}) as { status?: number; code?: string }; return code === "cancelled" || (status >= 400 && status < 500 && status !== 408); };

/** Returns `data` or throws `ApiError`. Every supabase-js call goes through this. */
export function unwrap<T>(res: {
  data: T | null;
  error: Pick<PostgrestError, "message" | "code"> | null;
  status?: number;
}): T {
  if (res.error) {
    throw new ApiError(res.error.message, { code: res.error.code, status: res.status });
  }
  if (res.data === null) throw new ApiError("No data returned", { status: res.status });
  return res.data;
}
