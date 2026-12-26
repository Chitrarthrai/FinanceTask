import { AppState } from "react-native";
import { createApiClient } from "@financetask/api";
import { focusManager } from "@tanstack/react-query";
import { fetchInTime } from "./fetch";
import { secureStorage } from "./secureStorage";

export const api = createApiClient(
  process.env.EXPO_PUBLIC_SUPABASE_URL ?? "",
  process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? "",
  secureStorage,
  fetchInTime,
);

/** Where the links in emails open. */
export const site = process.env.EXPO_PUBLIC_WEB_URL || undefined;

// Public on purpose; the guard_demo_user trigger protects the account server-side.
export const demo = {
  email: process.env.EXPO_PUBLIC_DEMO_EMAIL,
  password: process.env.EXPO_PUBLIC_DEMO_PASSWORD,
};

// Timers stop in the background: refresh the token, and refetch (a new day means a new allowance), on return.
AppState.addEventListener("change", (state) => {
  const active = state === "active";
  focusManager.setFocused(active);
  void (active ? api.auth.startAutoRefresh() : api.auth.stopAutoRefresh());
});
