import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useState } from "react";
import type { TransactionInput } from "@financetask/core";

const calls: { input: TransactionInput; ok: () => void; no: (e: unknown) => void }[] = [];
vi.mock("@financetask/api", () => ({
  useCreateTransaction: () => {
    const [isPending, set] = useState(false); const [error, setError] = useState<unknown>(null);
    return { isPending, error, isError: !!error, reset: () => setError(null), mutateAsync: (input: TransactionInput) => new Promise((res, rej) => { set(true); setError(null); calls.push({ input, ok: () => { set(false); res({ ...input }); }, no: (e) => { set(false); setError(e); rej(e); } }); }) };
  },
  useSetRepeat: () => ({ isPending: false, mutateAsync: async () => {} }),
}));
import { MemoryRouter } from "react-router-dom";
import { KeptProvider } from "../lib/kept";
import { AddLine } from "./AddLine";
import { EntriesWaiting } from "./EntriesWaiting";

afterEach(() => { cleanup(); calls.length = 0; });
const line = () => render(<AddLine start={null} onStarted={() => {}} categories={[]} past={[]} spent={new Map()} hint="" currency="INR" timeZone="Asia/Kolkata" onAdded={() => {}} onRepeatFailed={() => {}} />);
const amt = () => screen.getByLabelText("Amount") as HTMLInputElement;
const what = () => screen.getByLabelText("What was it?") as HTMLInputElement;
const type = (a: string, t: string) => { fireEvent.change(amt(), { target: { value: a } }); fireEvent.change(what(), { target: { value: t } }); };
const enter = () => fireEvent.submit(screen.getByRole("form", { name: "Add a transaction" }));
const offline = { status: 0, message: "Failed to fetch" };

it("the first of two failed entries is still offered", async () => {
  line(); type("120", "Chai"); enter();
  type("500", "Auto"); calls[0].no(offline);
  await screen.findByText("Bring it back");
  enter(); calls[1].no(offline);
  await waitFor(() => expect(what().value).toBe("Auto"));
  expect(document.body.textContent).toContain("Chai");
});
it("Bring it back does not wipe what is on the line", async () => {
  line(); type("120", "Chai"); enter();
  type("500", "Auto"); calls[0].no(offline);
  fireEvent.click(await screen.findByText("Bring it back"));
  expect(what().value).toBe("Chai");
  expect(document.body.textContent).toContain("Auto");
});
it("an uncertain save is still called uncertain after the next one succeeds", async () => {
  line(); type("120", "Chai"); enter();
  type("500", "Auto"); calls[0].no(offline);
  await screen.findByText(/may not be saved/);
  enter(); calls[1].ok();
  await screen.findByText(/Added Auto/);
  expect(document.body.textContent).toContain("may not be saved");
});
it("an entry that comes back is still an income", async () => {
  line(); fireEvent.click(screen.getByLabelText("Income"));
  fireEvent.change(amt(), { target: { value: "900" } }); fireEvent.change(screen.getByLabelText("Where from?"), { target: { value: "Refund" } }); enter();
  fireEvent.click(screen.getByLabelText("Expense")); type("500", "Auto"); calls[0].no(offline);
  fireEvent.click(await screen.findByText("Bring it back")); enter();
  expect(calls[1].input).toMatchObject({ type: "income", title: "Refund", id: (calls[0].input as { id?: string }).id });
});
it.each(["before", "after"])("leaving the page %s it fails doesn't lose an entry", async (when) => {
  const page = (on: boolean) => <MemoryRouter initialEntries={["/"]}><KeptProvider>{on ? <AddLine start={null} onStarted={() => {}} categories={[]} past={[]} spent={new Map()} hint="" currency="INR" timeZone="Asia/Kolkata" onAdded={() => {}} onRepeatFailed={() => {}} /> : <EntriesWaiting />}</KeptProvider></MemoryRouter>;
  const { rerender } = render(page(true));
  type("120", "Chai"); enter();
  if (when === "after") { calls[0].no(offline); await screen.findByText(/may not be saved/); }
  rerender(page(false));
  if (when === "before") calls[0].no(offline);
  await screen.findByText(/“Chai” may not be saved/);
  rerender(page(true));
  fireEvent.click(await screen.findByText("Bring it back"));
  expect(what().value).toBe("Chai");
});
