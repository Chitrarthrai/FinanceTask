import { errorText } from "@financetask/core";

export const MAC = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.userAgent);

/** Why an entry isn't known to be saved. Without an answer it may have been; the same form sends the same entry, so trying again is safe. */
export const notSaved = (e: unknown): string => {
  const status = (e as { status?: number } | null)?.status;
  return status === 0 || status === 408 || status! >= 500 ? "No answer came back, so this may not be saved. Try again here: it can't be added twice." : `Not saved. ${errorText(e, "Check your connection and try again.")}`;
};
