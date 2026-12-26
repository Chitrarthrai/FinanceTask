/** Stored name, what it shows, and the drawing. */
export const CATEGORY_ICONS = [
  ["utensils", "Fork and knife", "M7 3v8M5 3v5a2 2 0 0 0 4 0V3M7 11v10M16 3c-2 0-3 3-3 6s1 4 3 4v8"],
  ["shopping-cart", "Cart", "M3 4h2l2 11h11l2-8H6M9 20h.01M17 20h.01"],
  ["car", "Car", "M5 16V11l2-5h10l2 5v5M5 16h14M7 16v2M17 16v2"],
  ["shopping-bag", "Bag", "M6 8h12l-1 12H7ZM9 8a3 3 0 0 1 6 0"],
  ["heart-pulse", "Heart", "M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.5-7 10-7 10Z"],
  ["paw-print", "Paw", "M8 10a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM16 10a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM12 20c-3 0-5-2-5-4s2-4 5-4 5 2 5 4-2 4-5 4Z"],
  ["zap", "Lightning", "M13 3 5 14h6l-1 7 8-11h-6Z"],
  ["star", "Star", "M12 3l2.6 5.5 6 .8-4.4 4.2 1 6-5.2-2.9-5.2 2.9 1-6L3.4 9.3l6-.8Z"],
  ["home", "House", "M3 11 12 4l9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1Z"],
  ["wifi", "Wi-Fi", "M3 9a14 14 0 0 1 18 0M6 12.5a9 9 0 0 1 12 0M9 16a4.5 4.5 0 0 1 6 0M12 19.5h.01"],
  ["receipt", "Receipt", "M6 3h12v18l-3-2-3 2-3-2-3 2ZM9 8h6M9 12h6"],
  ["film", "Film", "M4 5h16v14H4zM8 5v14M16 5v14M4 9.5h4M4 14.5h4M16 9.5h4M16 14.5h4"],
  ["wallet", "Wallet", "M3 7h18v12H3zM3 11h18M16 15h2"],
  ["user", "Person", "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4 21a8 8 0 0 1 16 0"],
  ["shield", "Shield", "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6Z"],
  ["circle-ellipsis", "Dots", "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM8 12h.01M12 12h.01M16 12h.01"],
] as const;

export function CategoryIcon({ name, size = 16 }: { name: string | null; size?: number }) {
  const icon = CATEGORY_ICONS.find(([n]) => n === name);
  return icon ? <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="flex-none"><path d={icon[2]} /></svg> : null;
}
