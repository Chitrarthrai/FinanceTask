// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { Profile } from "@financetask/api";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { accountGone } from "../../lib/accountGone";
import { DeleteAccount } from "./DeleteAccount";
import { PhotoEditor } from "./Photo";

const api = vi.hoisted(() => ({ deleteAccount: vi.fn(), exportRows: vi.fn(), signOut: vi.fn(), useApiClient: () => ({}), useAvatar: () => ({}), useSaveAvatar: vi.fn() }));
vi.mock("@financetask/api", () => api);
const me = (over: Partial<Profile> = {}): Profile => ({ fullName: "Asha", timezone: "Asia/Kolkata", currency: "INR", weekStart: 1, avatarPath: null, quietHours: null, isDemo: false, email: "a@b.in", ...over });
const show = (p: Profile) => render(<MemoryRouter><DeleteAccount p={p} /></MemoryRouter>);
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const toLast = () => { press("Continue"); fireEvent.change(screen.getByLabelText("Type DELETE to confirm"), { target: { value: "DELETE" } }); press("Continue"); };

beforeEach(() => { vi.clearAllMocks(); api.signOut.mockResolvedValue(undefined); api.useSaveAvatar.mockReturnValue({ mutateAsync: vi.fn(), isPending: false }); });
afterEach(cleanup);

it("the demo can't be deleted", () => {
  show(me({ isDemo: true }));
  expect(screen.getByText("Deleting is off in the demo")).toBeTruthy();
  expect(screen.queryByRole("button")).toBeNull();
});
it("asks for the exact word, then once more, before anything is deleted", async () => {
  api.deleteAccount.mockResolvedValue(true);
  show(me());
  press("Continue");
  const next = () => screen.getByRole<HTMLButtonElement>("button", { name: "Continue" }).disabled;
  fireEvent.change(screen.getByLabelText("Type DELETE to confirm"), { target: { value: "delete" } });
  expect(next()).toBe(true);
  fireEvent.change(screen.getByLabelText("Type DELETE to confirm"), { target: { value: "DELETE" } });
  expect(next()).toBe(false);
  press("Continue");
  expect(api.deleteAccount).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText("Your password"), { target: { value: "pw" } });
  press("Delete my account");
  await waitFor(() => expect(api.signOut).toHaveBeenCalled());
  expect(accountGone()).toEqual({ clean: true });
});
it("says nothing was removed only when the server answered", async () => {
  api.deleteAccount.mockRejectedValueOnce(Object.assign(new Error("x"), { status: 500 })).mockRejectedValueOnce(new TypeError("Failed to fetch"));
  show(me());
  toLast();
  fireEvent.change(screen.getByLabelText("Your password"), { target: { value: "pw" } });
  press("Delete my account");
  expect((await screen.findByRole("alert")).textContent).toMatch(/Nothing was removed/);
  press("Delete my account");
  await waitFor(() => expect(screen.getByRole("alert").textContent).toMatch(/couldn't tell/));
  expect(api.signOut).not.toHaveBeenCalled();
});
it("refuses a file that isn't a picture, and removes a photo", async () => {
  const mutateAsync = vi.fn().mockResolvedValue(undefined);
  api.useSaveAvatar.mockReturnValue({ mutateAsync, isPending: false });
  render(<PhotoEditor p={me({ avatarPath: "u/a.jpg" })} />);
  fireEvent.change(screen.getByLabelText("Profile photo"), { target: { files: [new File(["x"], "a.pdf", { type: "application/pdf" })] } });
  expect(screen.getByRole("alert").textContent).toMatch(/isn't a picture/);
  press("Remove photo");
  expect((await screen.findByRole("status")).textContent).toBe("Photo removed");
  expect(mutateAsync).toHaveBeenCalledWith({ old: "u/a.jpg", photo: null });
});
