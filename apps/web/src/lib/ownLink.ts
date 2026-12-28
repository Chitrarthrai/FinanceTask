import { demoSignedIn, storedUser } from "./lastCopy";

const whose = (token: string): string | null => {
  try { return (JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))) as { sub?: string }).sub ?? null; } catch { return null; }
};

let refused = false;
/** This page was opened with a link for another account than the one signed in here. */
export const linkRefused = (): boolean => refused;

/** A link can carry a sign-in. Someone who is signed in keeps their own, or a link could move them into another person's account unseen. The shared demo is nobody's own. */
export function ownLink(params: Record<string, string>): boolean {
  if (params.error || params.error_description || params.error_code) return true;
  if (!params.access_token) return false;
  const here = storedUser();
  refused = !(here === null || demoSignedIn() || here === whose(params.access_token));
  return !refused;
}
