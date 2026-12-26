import { useSyncExternalStore } from "react";

const from = (width: number) => {
  const query = () => window.matchMedia?.(`(min-width: ${width}px)`);
  const subscribe = (cb: () => void) => {
    const m = query();
    m?.addEventListener("change", cb);
    return () => m?.removeEventListener("change", cb);
  };
  return [subscribe, () => query()?.matches ?? false] as const;
};
const desktop = from(1024), tablet = from(768);

/** True on the desktop layout (same width as Tailwind's `lg`). */
export const useWide = () => useSyncExternalStore(...desktop);
/** True from a tablet held upright (Tailwind's `md`) upwards. */
export const useRoomy = () => useSyncExternalStore(...tablet);
