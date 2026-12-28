import { describe, expect, it } from "vitest";
import { errorText, nearDate } from "./labels";

it("nearDate names the year only when it isn't this one", () => {
  expect(nearDate("2026-12-28", "2026-12-25")).toBe("28 Dec");
  expect(nearDate("2027-12-25", "2026-12-25")).toBe("25 Dec 2027");
});

describe("errorText", () => {
  const status = (message: string, status: number) => Object.assign(new Error(message), { status });

  it("says a lost connection in plain words, whatever the browser calls it", () => {
    for (const m of ["Failed to fetch", "TypeError: Failed to fetch", "Load failed", "NetworkError when attempting to fetch resource.", "Network request failed"]) {
      expect(errorText(new Error(m), "x")).toBe("Check your connection and try again.");
    }
  });
  it("never shows a server's own words for a server failure", () => {
    expect(errorText(status("upstream timeout", 504), "x")).toBe("The server had a problem. Try again in a minute.");
  });
  it("never shows a server's own words for a refusal either", () => {
    const api = (message: string, more: object) => Object.assign(new Error(message), { name: "ApiError" }, more);
    expect(errorText(api('new row violates check constraint "x"', { code: "23514", status: 400 }), "x")).toMatch(/didn't accept/);
    expect(errorText(api("This account has reached its limit of 5000 payee names", { code: "23514", status: 400 }), "x")).toBe("This account has reached its limit of 5000 payee names. Delete some you no longer need.");
    expect(errorText(api("JWT expired", { code: "PGRST303", status: 401 }), "x")).toBe("Your sign-in has ended. Sign in again.");
    expect(errorText(api("Transaction not found", { code: "PGRST116", status: 404 }), "x")).toBe("It isn't there any more. Reload the page.");
    expect(errorText(api("Request rate limit reached", { code: "over_request_rate_limit", status: 429 }), "x")).toMatch(/Too many tries/);
    // Only a row that is gone is "not there": a missing address on sign-in or an add is not.
    expect(errorText(api("requested path is invalid", { status: 404 }), "Try again.")).toBe("Try again.");
    expect(errorText(api("weird", { status: 400 }), "Try again.")).toBe("Try again.");
    expect(errorText(api("weird", {}), "Try again.")).toBe("Try again.");
  });
  it("keeps messages written for people, and falls back when there is none", () => {
    expect(errorText(Object.assign(status("The current password is wrong", 400), { plain: true }), "x")).toBe("The current password is wrong");
    expect(errorText(new Error("Rent: enter an amount"), "x")).toBe("Rent: enter an amount");
    expect(errorText("odd", "x")).toBe("x");
  });
});
