import { render, screen } from "@testing-library/react-native";
import { DashboardScreen } from "./DashboardScreen";

const mockUseBudget = jest.fn();
jest.mock("@financetask/api", () => ({
  useBudget: () => mockUseBudget(),
  useApiClient: () => ({}),
  signOut: jest.fn(),
}));

const base = { remainingToday: 41636, currency: "INR", daysRemaining: 11, poolRemaining: 878000, health: "healthy" };
const show = async (data: object) => {
  mockUseBudget.mockReturnValue({ isSuccess: true, data: { ...base, ...data } });
  await render(<DashboardScreen />);
};

describe("DashboardScreen", () => {
  it("shows what is left today and the days left", async () => {
    await show({});
    expect(screen.getByText("You can spend ₹416.36 more today")).toBeTruthy();
    expect(screen.getByText(/11 days left/)).toBeTruthy();
  });
  it("shows the overspend", async () => {
    await show({ remainingToday: -12000 });
    expect(screen.getByText("₹120.00 over today")).toBeTruthy();
  });
  it("asks an unconfigured user to finish setup", async () => {
    await show({ health: "unconfigured" });
    expect(screen.getByText("Finish setup")).toBeTruthy();
    expect(screen.queryByTestId("hero-remaining")).toBeNull();
  });
});
