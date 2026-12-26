import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { page } from "./page";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
const wrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>;

vi.mock("@financetask/api", () => ({ useApiClient: () => ({}), allowRenewal: () => {} }));
vi.mock("./useOnline", () => ({ useOnline: () => false }));
afterEach(cleanup);
it("a page that couldn't be fetched can be tried again, and is there at once the next time", async () => {
  const load = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValue(() => <p>Tasks</p>);
  const Tasks = page("/tasks", load);
  render(<Tasks />, { wrapper });
  fireEvent.click(await screen.findByRole("button", { name: /again/i }));
  expect(await screen.findByText("Tasks")).toBeTruthy();
  cleanup();
  render(<Tasks />, { wrapper });
  expect(screen.getByText("Tasks")).toBeTruthy();
  expect(load).toHaveBeenCalledTimes(2);
});
