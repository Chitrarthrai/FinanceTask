import { useEffect } from "react";
import { Linking } from "react-native";
import { onSharedText, takeSharedText } from "./phone";
import { onReminderTap } from "./reminders";

export type Entry = { open: string } | { shared: string };

/** What opened the app: a widget, a reminder or a shared message. It only ever opens a page or a form; nothing is saved from here. */
export function useEntry(run: (e: Entry) => void): void {
  useEffect(() => {
    const link = (url: string | null) => { const path = /^financetask:\/\/([a-z/]+)\/?$/.exec(url ?? "")?.[1]; if (path) run({ open: path }); };
    const shared = () => { const text = takeSharedText(); if (text) run({ shared: text }); };
    void Linking.getInitialURL().then((url) => { if (url && !handled.has(url)) { handled.add(url); link(url); } });
    shared();
    const stops = [onSharedText(shared), onReminderTap(() => run({ open: "tasks" }))];
    const sub = Linking.addEventListener("url", (e) => link(e.url));
    return () => { sub.remove(); stops.forEach((stop) => stop()); };
  }, [run]);
}
/** The address that started the app stays the same for as long as it runs; it counts once. */
const handled = new Set<string>();
