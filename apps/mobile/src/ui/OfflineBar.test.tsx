import type { ApiClient } from "@financetask/api";
import { QueryClient } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { isWaiting, putAside, startOffline } from "../lib/offline";
import { OfflineBar } from "./OfflineBar";

jest.mock("expo-file-system", () => jest.requireActual("../lib/files.mock"));
jest.mock("@financetask/api", () => ({ allowRenewal: () => undefined }));

it("says there is no connection, lists what waits, and lets you remove it", async () => {
  let tell: (event: string, session: unknown) => void = () => undefined;
  const client = { auth: { onAuthStateChange: (f: typeof tell) => { tell = f; return { data: { subscription: { unsubscribe: () => undefined } } }; }, getSession: async () => ({}) } } as unknown as ApiClient;
  const stop = startOffline(client, new QueryClient());
  tell("SIGNED_IN", { user: { id: "me" } });
  tell("INITIAL_SESSION", null); // the sign-in couldn't be renewed
  putAside({ kind: "transaction", id: "tea", source: "manual", input: { type: "expense", amount: 30000, title: "Tea", categoryId: null, occurredAt: "2026-12-15T06:00:00Z" } });
  await render(<OfflineBar zone="Asia/Kolkata" currency="INR" />);
  expect(screen.getByText("You're offline. 1 waiting to be sent.")).toBeTruthy();
  await fireEvent.press(screen.getByText("See"));
  expect(screen.getByText("−₹300.00")).toBeTruthy();
  await fireEvent.press(screen.getByLabelText("Remove Tea"));
  expect(isWaiting("tea")).toBe(false);
  expect(screen.getByText("You're offline.")).toBeTruthy();
  await screen.unmount();
  stop();
});
