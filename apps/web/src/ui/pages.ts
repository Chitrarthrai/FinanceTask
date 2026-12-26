import type { IconName } from "./Icon";

export interface Page { to: string; label: string; icon: IconName; /** Its name in the phone's bottom bar, if it has a place there. */ dock?: string; /** Its name in the tabs of Money, which is where a phone reaches it. */ money?: string; /** Not in the rail: a page inside another one. */ within?: string }

/** Every page that exists. The rail, dock, tabs and command bar all read this, so none can point at a missing page. */
export const PAGES: Page[] = [
  { to: "/", label: "Home", dock: "Home", icon: "home" },
  { to: "/transactions", label: "Transactions", dock: "Money", money: "Activity", icon: "money" },
  { to: "/repeats", label: "Repeats", within: "/transactions", icon: "repeat" },
  { to: "/review", label: "Review", money: "Review", icon: "sms" },
  { to: "/categories", label: "Categories", money: "Categories", icon: "orbit" },
  { to: "/analytics", label: "Analytics", money: "Analytics", icon: "chart" },
  { to: "/reports", label: "Reports", money: "Reports", icon: "report" },
  { to: "/tasks", label: "Tasks", dock: "Tasks", icon: "tasks" },
  { to: "/settings", label: "Settings", dock: "Settings", icon: "settings" },
];
export const RAIL = PAGES.filter((p) => !p.within);
export const DOCK = PAGES.filter((p) => p.dock);
export const MONEY = PAGES.filter((p) => p.money);
