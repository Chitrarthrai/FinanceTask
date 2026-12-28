import { afterEach, expect, it, vi } from "vitest";
import { linkRefused, ownLink } from "./ownLink";

const token = (sub: string) => `h.${btoa(JSON.stringify({ sub }))}.s`;
afterEach(() => { localStorage.clear(); vi.unstubAllEnvs(); });

it("a link signs in only when nobody else is signed in here", () => {
  expect(ownLink({})).toBe(false);
  expect(ownLink({ access_token: token("other") })).toBe(true);
  localStorage.setItem("sb-x-auth-token", JSON.stringify({ user: { id: "me" } }));
  expect(ownLink({ access_token: token("other") })).toBe(false);
  expect(ownLink({ access_token: "nonsense" })).toBe(false);
  expect(ownLink({ access_token: token("me") })).toBe(true); // their own reset link
  expect(ownLink({ error_code: "otp_expired" })).toBe(true);
});
it("remembers a refused link, and lets a real one replace the shared demo", () => {
  vi.stubEnv("VITE_DEMO_EMAIL", "demo@x.in");
  localStorage.setItem("sb-x-auth-token", JSON.stringify({ user: { id: "me", email: "a@b.in" } }));
  expect(ownLink({ access_token: token("other") })).toBe(false);
  expect(linkRefused()).toBe(true);
  localStorage.setItem("sb-x-auth-token", JSON.stringify({ user: { id: "demo", email: "demo@x.in" } }));
  expect(ownLink({ access_token: token("other") })).toBe(true);
  expect(linkRefused()).toBe(false);
});
