// @vitest-environment jsdom
import { createElement, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { ApiClient } from "./client";
import { ApiProvider } from "./hooks";
import { signIn, signOut, useSession } from "./session";

type Listener = (event: string, session: { user: { id: string } } | null) => void;

function setup() {
  let emit: Listener = () => {};
  const unsubscribe = vi.fn();
  const auth = {
    onAuthStateChange: vi.fn((cb: Listener) => {
      emit = cb;
      return { data: { subscription: { unsubscribe } } };
    }),
    signInWithPassword: vi.fn(async (): Promise<unknown> => ({ error: null })),
    signOut: vi.fn(async (): Promise<unknown> => ({ error: null })),
  };
  const client = { auth } as unknown as ApiClient;
  const qc = new QueryClient();
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(QueryClientProvider, { client: qc }, createElement(ApiProvider, { client, children }));
  const send = (id: string | null) => act(() => emit("X", id ? { user: { id } } : null));
  return { auth, client, qc, wrapper, send, unsubscribe };
}

describe("useSession", () => {
  it("is loading until the first event, then follows sign in and out", () => {
    const s = setup();
    const { result, unmount } = renderHook(() => useSession(), { wrapper: s.wrapper });
    expect(result.current).toEqual({ status: "loading" });
    s.send(null);
    expect(result.current).toEqual({ status: "signedOut" });
    s.send("a");
    expect(result.current).toEqual({ status: "signedIn", userId: "a" });
    unmount();
    expect(s.unsubscribe).toHaveBeenCalled();
  });

  it("drops cached data when the user changes, but not on a token refresh", () => {
    const s = setup();
    renderHook(() => useSession(), { wrapper: s.wrapper });
    s.send("a");
    s.qc.setQueryData(["budget", "auto"], 1);
    s.send("a");
    expect(s.qc.getQueryData(["budget", "auto"])).toBe(1);
    s.send(null);
    expect(s.qc.getQueryData(["budget", "auto"])).toBeUndefined();
  });
});

describe("signIn / signOut", () => {
  it("surfaces a rejected password as ApiError", async () => {
    const s = setup();
    s.auth.signInWithPassword.mockResolvedValue({
      error: { message: "Invalid login credentials", code: "invalid_credentials", status: 400 },
    });
    await expect(signIn(s.client, "a@b.c", "x")).rejects.toMatchObject({ name: "ApiError", code: "invalid_credentials" });
  });

  it("signs out this device only, so demo visitors don't sign each other out", async () => {
    const s = setup();
    await signOut(s.client);
    expect(s.auth.signOut).toHaveBeenCalledWith({ scope: "local" });
  });
});
