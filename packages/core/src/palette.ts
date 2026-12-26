/** The default categories were seeded with these colours; each maps to a slot (1 to 8) of the design's palette. */
const SLOTS: Record<string, number> = {
  "#F97316": 1, // Food
  "#0EA5E9": 2, // Utilities
  "#6366F1": 3, // Rent
  "#14B8A6": 4, // Transport
  "#A855F7": 5, // Entertainment
  "#EC4899": 6, // Shopping
  "#22C55E": 7, // Health
  "#10B981": 7, // Salary
  "#64748B": 8, // Other
};

/** Palette slot for a stored category colour, or null when the user picked their own. No colour counts as "Other". */
export const paletteSlot = (color: string | null): number | null =>
  color === null ? 8 : (SLOTS[color.toUpperCase()] ?? null);

/** The design's eight colours, and what is stored for each. Slot = index + 1. */
export const PALETTE = [
  { name: "Shu", color: "#F97316" },
  { name: "Kincha", color: "#0EA5E9" },
  { name: "Matcha", color: "#6366F1" },
  { name: "Ai", color: "#14B8A6" },
  { name: "Fuji", color: "#A855F7" },
  { name: "Sakura", color: "#EC4899" },
  { name: "Tokusa", color: "#22C55E" },
  { name: "Kurumi", color: "#64748B" },
] as const;
