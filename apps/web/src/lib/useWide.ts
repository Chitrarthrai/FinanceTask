import { useSyncExternalStore } from "react";

const query = () => window.matchMedia?.("(min-width: 1024px)");
const subscribe = (cb: () => void) => {
  const m = query();
  m?.addEventListener("change", cb);
  return () => m?.removeEventListener("change", cb);
};

/** True on the desktop layout (same width as Tailwind's `lg`). */
export const useWide = () => useSyncExternalStore(subscribe, () => query()?.matches ?? false);
