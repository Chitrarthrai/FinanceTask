import type { IconName } from "./Icon";

export interface Page { to: string; label: string; icon: IconName; /** Its name in the phone's bottom bar, if it has a place there. */ dock?: string; /** Its name in the tabs of a dock page, which is where a phone reaches it. */ tab?: { of: "Money" | "Tasks"; label: string }; /** Not in the rail: a page inside another one. */ within?: string }

/** Every page that exists. The rail, dock, tabs and command bar all read this, so none can point at a missing page. */
export const PAGES: Page[] = [
  { to: "/", label: "Home", dock: "Home", icon: "home" },
  { to: "/transactions", label: "Transactions", dock: "Money", tab: { of: "Money", label: "Activity" }, icon: "money" },
  { to: "/repeats", label: "Repeats", within: "/transactions", icon: "repeat" },
  { to: "/review", label: "Review", tab: { of: "Money", label: "Review" }, icon: "sms" },
  { to: "/categories", label: "Categories", tab: { of: "Money", label: "Categories" }, icon: "orbit" },
  { to: "/analytics", label: "Analytics", tab: { of: "Money", label: "Analytics" }, icon: "chart" },
  { to: "/reports", label: "Reports", tab: { of: "Money", label: "Reports" }, icon: "report" },
  { to: "/tasks", label: "Tasks", dock: "Tasks", tab: { of: "Tasks", label: "Tasks" }, icon: "tasks" },
  { to: "/notes", label: "Notes", tab: { of: "Tasks", label: "Notes" }, icon: "note" },
  { to: "/settings", label: "Settings", dock: "Settings", icon: "settings" },
];
export const RAIL = PAGES.filter((p) => !p.within);
export const DOCK = PAGES.filter((p) => p.dock);
/** The pages beside this one in a phone's tabs. */
export const tabsOf = (pathname: string) => { const of = PAGES.find((p) => p.to === pathname)?.tab?.of; return of ? PAGES.filter((p) => p.tab?.of === of) : []; };
