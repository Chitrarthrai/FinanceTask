import { paletteSlot } from "@financetask/core";

export function categoryColor(color: string | null): string {
  const slot = paletteSlot(color);
  return slot === null ? (color as string) : `var(--color-category-${slot})`;
}
