/** Without an answer after this long there is no useful connection. The phone itself would wait for ever. */
const PATIENCE = 15_000;

/** Photos, other files and the assistant may take longer, so only the database and the sign-in are cut short. */
export const fetchInTime: typeof fetch = async (input, init) => {
  if (/\/(storage|functions)\/v1\//.test(typeof input === "string" ? input : input instanceof URL ? input.href : input.url)) return fetch(input, init);
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), PATIENCE);
  init?.signal?.addEventListener("abort", () => stop.abort());
  try { return await fetch(input, { ...init, signal: stop.signal }); } finally { clearTimeout(timer); }
};
