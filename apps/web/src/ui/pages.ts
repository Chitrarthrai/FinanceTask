/** Every page that exists. The rail, dock and command bar all read this, so none can point at a missing page. */
export const PAGES = [
  { to: "/", label: "Home", dock: "Home", icon: "home" },
  { to: "/transactions", label: "Transactions", dock: "Money", icon: "money" },
  { to: "/tasks", label: "Tasks", dock: "Tasks", icon: "tasks" },
  { to: "/settings", label: "Settings", dock: "Settings", icon: "settings" },
] as const;
