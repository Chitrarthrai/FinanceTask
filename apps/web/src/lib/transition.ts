import { flushSync } from "react-dom";
import { reducedMotion } from "./prefs";

let last: { x: number; y: number } | null = null;
if (typeof window !== "undefined") {
  window.addEventListener("pointerdown", (e) => { last = { x: e.clientX, y: e.clientY }; }, { capture: true, passive: true });
  window.addEventListener("keydown", () => { last = null; }, { capture: true, passive: true });
}

/** Changes the look of the whole page smoothly: "reveal" opens as a circle from where it was pressed, "fade" blends. At once where motion is off or the browser can't. */
export function transition(kind: "reveal" | "fade", change: () => void): void {
  const still = reducedMotion() || document.documentElement.dataset.visuals !== "full";
  if (still || typeof document.startViewTransition !== "function") return change();
  const t = document.startViewTransition(() => flushSync(change));
  if (kind === "fade") return void t.finished.catch(() => {});
  const { x, y } = last ?? { x: innerWidth / 2, y: 0 };
  const far = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  // A newer change skips this one: that isn't an error.
  void t.finished.catch(() => {});
  void t.ready.then(() => {
    const how = { duration: 380, easing: "cubic-bezier(0.2, 0, 0, 1)" };
    document.documentElement.animate({ clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${far}px at ${x}px ${y}px)`] }, { ...how, pseudoElement: "::view-transition-new(root)" });
    document.documentElement.animate({ opacity: [1, 1] }, { ...how, pseudoElement: "::view-transition-old(root)" });
  }).catch(() => {});
}
