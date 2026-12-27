/** Ref for a column with the class `side`: it stays in view beside a longer one. A column taller than the window stops at its own end, so it needs its height. */
export function side(el: HTMLElement | null) {
  if (!el || typeof ResizeObserver === "undefined") return;
  const size = new ResizeObserver(() => el.style.setProperty("--h", `${el.offsetHeight}px`));
  size.observe(el);
  return () => size.disconnect();
}

/** After choosing a filter far down the list: back to its first row. */
export function toFirstRow() {
  const row = document.querySelector<HTMLElement>(".filters[data-stuck]"), list = row?.parentElement;
  if (row && list) window.scrollBy(0, list.getBoundingClientRect().top - parseFloat(getComputedStyle(row).top));
}

/** Ref for a sticky row: `data-stuck` while the page scrolls under it, so it gets a ground of its own only then. */
export function stuck(el: HTMLElement | null) {
  if (!el) return;
  const look = () => { el.toggleAttribute("data-stuck", window.scrollY > 0 && el.getBoundingClientRect().top <= parseFloat(getComputedStyle(el).top) + 1); };
  look();
  window.addEventListener("scroll", look, { passive: true });
  window.addEventListener("resize", look);
  return () => { window.removeEventListener("scroll", look); window.removeEventListener("resize", look); };
}
