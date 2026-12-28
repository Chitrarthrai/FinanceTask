import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";

const link = vi.hoisted(() => ({ refused: false }));
vi.mock("../lib/ownLink", () => ({ linkRefused: () => link.refused }));
vi.mock("../lib/push", () => ({ startPush: vi.fn() }));
vi.mock("@financetask/api", () => ({ useApiClient: () => ({}), useProfile: () => ({ data: { email: "a@b.in" } }), updatePassword: vi.fn(), signOut: vi.fn() }));
import { ResetPassword } from "./ResetPassword";

afterEach(cleanup);
const show = () => render(<MemoryRouter><ResetPassword /></MemoryRouter>);

it("asks for a new password", () => { link.refused = false; show(); expect(screen.getByRole("button", { name: "Save password" })).toBeTruthy(); });
it("never changes the password of someone else who is signed in here", () => {
  link.refused = true; show();
  expect(screen.queryByRole("button", { name: "Save password" })).toBeNull();
  expect(screen.getByText(/signed in here as a@b.in/)).toBeTruthy();
});
