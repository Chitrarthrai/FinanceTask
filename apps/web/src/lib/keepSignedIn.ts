/** Set while a sign-in should end with the browser. The cookie has no end date, so closing the browser removes it. */
const KEY = "financetask.untilClosed", OPEN = "financetask-open=1";

export const untilClosed = () => localStorage.getItem(KEY) !== null;

/** Call before signing in. */
export function keepSignedIn(keep: boolean): void {
  if (keep) return localStorage.removeItem(KEY);
  localStorage.setItem(KEY, "1");
  document.cookie = `${OPEN}; path=/; SameSite=Lax`;
}

/** Drops a sign-in that was only meant for the last time the browser was open, and what was kept with it. */
export function forgetIfClosed(): void {
  if (!untilClosed() || document.cookie.includes(OPEN)) return;
  for (const k of Object.keys(localStorage)) if (/^sb-.*-auth-token/.test(k) || k === "financetask.lastCopy" || k === "financetask.setup" || k === "financetask.notes" || k === KEY) localStorage.removeItem(k);
}
