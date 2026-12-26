import { ApiError } from "@financetask/api";
import { budgetOn, planTimeline } from "@financetask/core";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { loadAll } from "../lib/page";
import { App } from "../App";
import { forgetIfClosed, keepSignedIn } from "../lib/keepSignedIn";
import { PrefsProvider } from "../lib/prefs";

const api = vi.hoisted(() => ({ useSession: vi.fn(), signedOutOnPurpose: vi.fn(() => false), useApiClient: vi.fn(() => ({})), signIn: vi.fn(), signUp: vi.fn(), requestPasswordReset: vi.fn(), resendConfirmation: vi.fn(), useBudget: vi.fn(), useSaveBudget: vi.fn(), useWaiting: vi.fn(() => ({ data: [] })) }));
vi.mock("@financetask/api", async (original) => ({ ...(await original<object>()), ...api }));
vi.mock("./Home", () => ({ Home: () => <p>Home page</p> }));
vi.mock("./Tasks", () => ({ Tasks: () => <p>Tasks page</p> }));
vi.mock("./Settings", () => ({ Settings: () => <p>Settings page</p> }));
vi.mock("../lib/api", () => ({ demo: { email: "demo@x.co", password: "demo-pass" } }));
vi.mock("../lib/taskEdits", () => ({ TaskEditsProvider: ({ children }: { children: React.ReactNode }) => children }));
vi.mock("../lib/reminders", () => ({ RemindersProvider: ({ children }: { children: React.ReactNode }) => children }));
vi.mock("../ui/Shell", () => ({ Aurora: () => null, Shell: ({ children }: { children: React.ReactNode }) => children }));

const At = () => { const l = useLocation(); return <output>{l.pathname + l.search}</output>; };
const app = (at: string) => <PrefsProvider><MemoryRouter initialEntries={[at]}><App /><At /></MemoryRouter></PrefsProvider>;
const session = (status: "signedIn" | "signedOut") => api.useSession.mockReturnValue(status === "signedIn" ? { status, userId: "u1" } : { status });
const at = () => document.querySelector("output")!.textContent;
const type = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));

const none = { monthlySalary: 0, fixed: [], variable: [], savings: { mode: "percent" as const, value: 0 }, emergencyFund: 0 };
const budget = (today: string) => ({ data: { ...budgetOn([], [], today), timeline: planTimeline([], [], today), plan: [], spends: [], settings: none, today, currency: "INR", timezone: "Asia/Kolkata" }, isError: false });
let save: ReturnType<typeof vi.fn>;
beforeAll(async () => { await loadAll(); }, 30_000);
beforeEach(() => {
  localStorage.clear();
  document.cookie = "financetask-open=; max-age=0; path=/";
  window.matchMedia = ((q: string) => ({ matches: q.includes("min-width"), addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  for (const f of [api.signIn, api.signUp, api.requestPasswordReset, api.resendConfirmation]) f.mockReset().mockResolvedValue(undefined);
  api.signedOutOnPurpose.mockReturnValue(false);
  session("signedOut");
  save = vi.fn(async () => {});
  api.useSaveBudget.mockReturnValue({ mutateAsync: save });
  api.useBudget.mockReturnValue(budget("2026-12-21"));
});
afterEach(cleanup);

it("strangers land on the start page, and pages behind the sign-in ask for it first", () => {
  render(app("/"));
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Know exactly what you can spend today.");
  expect(screen.getByRole("link", { name: "Try the demo" }).getAttribute("href")).toBe("/login?demo=1");
  cleanup();
  const page = render(app("/tasks?view=list"));
  expect(at()).toBe("/login");
  session("signedIn");
  page.rerender(app("/tasks?view=list"));
  expect(at()).toBe("/tasks?view=list");
});
it("a page that doesn't exist says so, signed in or not", () => {
  render(app("/taks"));
  expect(screen.getByRole("heading", { name: "This page doesn't exist" })).toBeTruthy();
  expect(screen.getByRole("link", { name: "Go to the start page" })).toBeTruthy();
  cleanup(); session("signedIn");
  render(app("/taks"));
  expect(screen.getByRole("link", { name: "Go to Home" })).toBeTruthy();
});
it("says when a sign-in ended by itself, and not after signing out", () => {
  session("signedIn");
  const page = render(app("/tasks"));
  session("signedOut");
  page.rerender(app("/tasks"));
  expect(screen.getByText(/^You've been signed out/)).toBeTruthy();
  cleanup(); session("signedIn");
  const other = render(app("/tasks"));
  api.signedOutOnPurpose.mockReturnValue(true);
  session("signedOut");
  other.rerender(app("/tasks"));
  expect(at()).toBe("/login");
  expect(screen.queryByText(/^You've been signed out/)).toBeNull();
});
it("a wrong password offers a reset after three tries, and a pause is called a pause", async () => {
  api.signIn.mockRejectedValue(new ApiError("x", { code: "invalid_credentials", status: 400 }));
  render(app("/login"));
  type("Email", " me@x.co "); type("Password", "wrong");
  for (let i = 0; i < 3; i++) await act(async () => press("Sign in"));
  expect(api.signIn).toHaveBeenLastCalledWith({}, "me@x.co", "wrong");
  expect(screen.getByRole("alert").textContent).toContain("Wrong email or password. Forgotten it? Reset your password");
  api.signIn.mockRejectedValue(new ApiError("x", { code: "over_request_rate_limit", status: 429 }));
  await act(async () => press("Sign in"));
  expect(screen.getByRole("alert").textContent).toContain("Signing in is paused for a few minutes.");
});
it("an address that isn't confirmed gets its link again, once a minute", async () => {
  vi.useFakeTimers();
  try {
    api.signIn.mockRejectedValue(new ApiError("x", { code: "email_not_confirmed", status: 400 }));
    render(app("/login"));
    type("Email", "me@x.co"); type("Password", "secret");
    await act(async () => press("Sign in"));
    await act(async () => press("Send it again"));
    expect(api.resendConfirmation).toHaveBeenCalledWith({}, "me@x.co", window.location.origin);
    expect(screen.getByRole("heading", { name: "Check your inbox" })).toBeTruthy();
    expect((screen.getByRole("button", { name: /^Send again in/ }) as HTMLButtonElement).disabled).toBe(true);
    act(() => { vi.advanceTimersByTime(61_000); });
    await act(async () => press("Send it again"));
    expect(screen.getByRole("heading", { name: "Sent again" })).toBeTruthy();
    press("Wrong address? Change it");
    expect((screen.getByLabelText("Email") as HTMLInputElement).value).toBe("me@x.co");
  } finally { vi.useRealTimers(); }
});
it("a link that no longer works leads to a new one of the same kind", async () => {
  render(app("/reset-password#error=access_denied&error_code=otp_expired&error_description=x"));
  expect(at()).toBe("/login?link=reset");
  expect(screen.getByRole("heading", { name: "This link no longer works" })).toBeTruthy();
  type("Email", "me@x.co");
  await act(async () => press("Send a new link"));
  expect(api.requestPasswordReset).toHaveBeenCalledWith({}, "me@x.co", `${window.location.origin}/reset-password`);
  expect(api.resendConfirmation).not.toHaveBeenCalled();
});
it("a sign-in that isn't kept is gone once the browser was closed", async () => {
  render(app("/login"));
  fireEvent.click(screen.getByRole("checkbox", { name: /^Keep me signed in/ }));
  type("Email", "me@x.co"); type("Password", "secret");
  await act(async () => press("Sign in"));
  localStorage.setItem("sb-x-auth-token", "{}"); localStorage.setItem("financetask.lastCopy", "{}"); localStorage.setItem("financetask.prefs", "{}");
  forgetIfClosed(); // a reload: still open
  expect(localStorage.getItem("sb-x-auth-token")).toBe("{}");
  document.cookie = "financetask-open=; max-age=0; path=/";
  forgetIfClosed();
  expect(Object.keys(localStorage)).toEqual(["financetask.prefs"]);
  keepSignedIn(true);
  localStorage.setItem("sb-x-auth-token", "{}");
  forgetIfClosed();
  expect(localStorage.getItem("sb-x-auth-token")).toBe("{}");
});

const setup = () => { session("signedIn"); localStorage.setItem("sb-x-auth-token", JSON.stringify({ user: { id: "u1" } })); return render(app("/setup")); };
it("the budget is poured step by step, and picked up again where it was left", async () => {
  setup();
  press("Next · Fixed costs");
  expect(screen.getByRole("alert").textContent).toBe("Salary: enter an amount above 0.");
  type("Salary each month", "85000");
  press("Next · Fixed costs");
  type("Rent, each month", "22000"); type("Maid, each month", "4000");
  expect(screen.getByText("₹59,000")).toBeTruthy();
  press("Next · Changing bills");
  cleanup();
  setup();
  expect(screen.getByRole("heading", { name: "Then the bills that change" })).toBeTruthy();
  type("Electricity, each month", "abc");
  press("Next · Set aside");
  expect(screen.getByRole("alert").textContent).toMatch(/^Electricity: /);
  type("Electricity, each month", "2000");
  press("Next · Set aside");
  expect(screen.getByText("₹40,000")).toBeTruthy(); // 85,000 − 26,000 − 2,000 − 20%
  press("Next · Already spent");
  type("Spent since 1 December", "7000");
  expect(screen.getByText("₹3,000")).toBeTruthy(); // 33,000 over the 11 days left
  await act(async () => press("Finish · see today"));
  expect(save).toHaveBeenCalledWith({ monthlySalary: 8500000, fixed: [{ name: "Rent", amount: 2200000 }, { name: "Maid", amount: 400000 }], variable: [{ name: "Electricity", amount: 200000 }], savings: { mode: "percent", value: 20 }, emergencyFund: 0, salaryDay: 1, alreadySpent: 700000 });
  await waitFor(() => expect(at()).toBe("/"));
  expect(localStorage.getItem("financetask.setup")).toBeNull();
});
it("two costs can't share a name, in either list", () => {
  setup();
  type("Salary each month", "85000");
  press("Next · Fixed costs");
  type("Rent, each month", "22000"); type("Maid, each month", "500");
  type("Name of cost 2", "rent");
  press("Next · Changing bills");
  expect(screen.getByRole("alert").textContent).toBe("You have two costs called “rent”. Rename or remove one.");
  type("Name of cost 2", "Maid");
  press("Next · Changing bills");
  type("Electricity, each month", "900"); type("Name of cost 1", "RENT");
  press("Next · Set aside");
  expect(screen.getByRole("alert").textContent).toBe("You have two costs called “RENT”. Rename or remove one.");
});
it("on the 1st nothing can have been spent, and a failed save keeps the answers", async () => {
  api.useBudget.mockReturnValue(budget("2026-12-01"));
  save.mockRejectedValue(new Error("Failed to fetch"));
  setup();
  expect(screen.getByText(/^Step 1 of 4/)).toBeTruthy();
  type("Salary each month", "31000");
  for (const n of ["Fixed costs", "Changing bills", "Set aside"]) press(`Next · ${n}`);
  fireEvent.change(screen.getByRole("slider"), { target: { value: "0" } });
  expect(screen.getByText("₹1,000")).toBeTruthy();
  await act(async () => press("Finish · see today"));
  expect(screen.getByRole("alert").textContent).toMatch(/^Couldn't save your budget\. .*Your answers are still here\.$/);
  expect(localStorage.getItem("financetask.setup")).toContain("31000");
});
it("someone who already has a budget changes it in Settings", () => {
  const plan = [{ startsOn: "2026-12-01", settings: { ...none, monthlySalary: 100 }, alreadySpent: 0 }];
  api.useBudget.mockReturnValue({ data: { ...budget("2026-12-21").data, ...budgetOn(plan, [], "2026-12-21"), plan } });
  session("signedIn");
  render(app("/setup"));
  expect(at()).toBe("/settings/budget");
});
