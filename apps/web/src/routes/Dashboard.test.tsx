import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Dashboard } from "./Dashboard";

const useBudget = vi.hoisted(() => vi.fn());
vi.mock("@financetask/api", () => ({ useBudget, useApiClient: () => ({}), signOut: vi.fn() }));

const base = { remainingToday: 41636, currency: "INR", daysRemaining: 11, poolRemaining: 878000, health: "healthy" };
const show = (data: object) => {
  useBudget.mockReturnValue({ isSuccess: true, data: { ...base, ...data } });
  render(<Dashboard />);
};

afterEach(cleanup);

describe("Dashboard", () => {
  it("shows what is left today and the days left", () => {
    show({});
    expect(screen.getByTestId("hero-remaining").textContent).toBe("You can spend ₹416.36 more today");
    expect(screen.getByText(/11 days left/)).toBeTruthy();
  });
  it("shows the overspend", () => {
    show({ remainingToday: -12000 });
    expect(screen.getByTestId("hero-remaining").textContent).toBe("₹120.00 over today");
  });
  it("asks an unconfigured user to finish setup", () => {
    show({ health: "unconfigured" });
    expect(screen.getByText("Finish setup")).toBeTruthy();
    expect(screen.queryByTestId("hero-remaining")).toBeNull();
  });
  it("shows an error with a retry, never a number", () => {
    useBudget.mockReturnValue({ isSuccess: false, isError: true, error: new Error("network down"), refetch: vi.fn() });
    render(<Dashboard />);
    expect(screen.getByRole("alert").textContent).toContain("Couldn't load your budget");
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
    expect(screen.queryByTestId("hero-remaining")).toBeNull();
  });
});
