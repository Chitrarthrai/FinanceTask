import { paletteSlot } from "@financetask/core";

/** A title inside a sentence, cut so that the sentence stays short. */
export const quoted = (title: string) => `“${title.length > 40 ? `${title.slice(0, 39).trimEnd()}…` : title}”`;

export function categoryColor(color: string | null): string {
  const slot = paletteSlot(color);
  return slot === null ? (color as string) : `var(--color-category-${slot})`;
}
