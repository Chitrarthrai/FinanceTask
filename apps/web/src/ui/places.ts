import type { IconName } from "./Icon";
import { PAGES } from "./pages";

export interface Place { to: string; label: string; about: string; icon: IconName; /** Other words people use for it. */ words?: string }

const ABOUT: Record<string, [about: string, words?: string]> = {
  "/": ["What you can spend today", "dashboard today allowance orb"],
  "/transactions": ["Everything you spent and earned", "money activity expenses income spending history receipts"],
  "/repeats": ["Money · what adds itself", "recurring subscriptions repeating payments"],
  "/review": ["Money · bank messages to check", "sms approve bank"],
  "/categories": ["Money · groups and limits", "limits groups planets"],
  "/analytics": ["Money · this month against the last", "insights charts trends compare"],
  "/reports": ["Money · monthly and yearly", "pdf csv export print year"],
  "/tasks": ["Board, list and calendar", "to do reminders calendar"],
  "/notes": ["Plans, lists and ideas", "write"],
  "/settings": ["Your account and budget", "account preferences"],
};
/** Everywhere the command bar can go: the pages, and the parts of Settings people look for by name. */
export const PLACES: Place[] = [
  ...PAGES.map((p) => ({ to: p.to, label: p.label, icon: p.icon, about: ABOUT[p.to]?.[0] ?? "Page", words: ABOUT[p.to]?.[1] })),
  { to: "/settings/budget", label: "Budget", about: "Settings · salary, savings, emergency fund", icon: "money", words: "salary savings emergency fund money" },
  { to: "/settings/costs", label: "Fixed costs", about: "Settings · rent and other fixed amounts", icon: "calendar", words: "rent maid insurance emi" },
  { to: "/settings/bills", label: "Changing bills", about: "Settings · electricity, internet", icon: "bolt", words: "electricity internet variable" },
  { to: "/settings/prefs", label: "Preferences", about: "Settings · theme, privacy, currency, week", icon: "settings", words: "quiet hours notifications reminders alerts week start monday sunday theme dark light mode currency time zone privacy" },
  { to: "/settings/security", label: "Security", about: "Settings · password, signing out", icon: "lock", words: "password sign out log out devices" },
  { to: "/settings/data", label: "Your data", about: "Settings · export, delete account", icon: "download", words: "delete account close remove export download csv backup" },
  { to: "/settings/profile", label: "Profile", about: "Settings · your name and photo", icon: "user", words: "name photo picture avatar account" },
];
const starts = (text: string, q: string) => text.toLowerCase().split(/[^\p{L}\p{N}]+/u).some((w) => w.startsWith(q));
/** By name first, then by the other words. Every word that was typed has to fit. */
export function findPlaces(text: string): Place[] {
  const q = text.trim().toLowerCase(), words = q.split(/\s+/).filter(Boolean);
  if (!q) return [];
  const named = PLACES.filter((p) => words.every((w) => starts(p.label, w)));
  return [...named, ...PLACES.filter((p) => !named.includes(p) && words.every((w) => starts(`${p.label} ${p.words ?? ""}`, w)))];
}
