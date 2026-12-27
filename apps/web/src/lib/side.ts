/** Ref for a column with the class `side`: it stays in view beside a longer one. A column taller than the window stops at its own end, so it needs its height. */
export function side(el: HTMLElement | null) {
  if (!el || typeof ResizeObserver === "undefined") return;
  const size = new ResizeObserver(() => el.style.setProperty("--h", `${el.offsetHeight}px`));
  size.observe(el);
  return () => size.disconnect();
}
