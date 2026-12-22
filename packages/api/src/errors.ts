import type { PostgrestError } from "@supabase/supabase-js";

export class ApiError extends Error {
  code?: string;
  status?: number;
  constructor(message: string, opts: { code?: string; status?: number } = {}) {
    super(message);
    this.name = "ApiError";
    this.code = opts.code;
    this.status = opts.status;
  }
}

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
