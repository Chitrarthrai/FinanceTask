import type { LocalDate } from "./dates";
import type { Minor } from "./money";

// The month as a Milky Way: categories are planets around today's money. Both apps draw it from this.

const RING = [0.42, 0.58, 0.74, 0.9];
const SECONDS = [44, 66, 92, 130];

interface Row { id: string | null; name: string; color: string | null; amount: Minor; limit: Minor | null }
interface Spent { type: string; reviewStatus: string; categoryId: string | null; localDate: LocalDate }

export interface Planet extends Row {
  /** Share of the limit used; null without a limit. */
  share: number | null;
  /** Different days with spending here. */
  days: number;
  /** 0 is the ring nearest the centre. */
  ring: number;
  radius: number;
  seconds: number;
  start: number;
  size: number;
}

/** The eight biggest categories; the closer to its limit, the closer to the centre. Two share each ring, on opposite sides. */
export function planets(rows: Row[], transactions: Spent[], width: number, R: number): Planet[] {
  const top = rows.slice(0, 8);
  const max = Math.max(1, ...top.map((r) => r.amount));
  return top
    .map((r) => ({ ...r, share: r.limit ? r.amount / r.limit : null }))
    .sort((a, b) => (b.share ?? -1) - (a.share ?? -1) || b.amount - a.amount)
    .map((r, i) => {
      const ring = Math.floor(i / 2);
      return {
        ...r,
        days: new Set(transactions.filter((t) => t.type === "expense" && t.reviewStatus === "approved" && t.categoryId === r.id).map((t) => t.localDate)).size,
        ring,
        radius: Math.round(R * RING[ring]),
        seconds: SECONDS[ring],
        start: ring * 47 + (i % 2) * 180 + 20,
        size: Math.round((10 + Math.sqrt(r.amount / max) * 16) * (width / 360)),
      };
    });
}

export interface Star { x: number; y: number; size: number; color?: string }

/** Always the same sky for the same size. */
function random(seed: number) {
  let s = seed;
  return () => (s = (s * 9301 + 49297) % 233280) / 233280;
}

/** Stars behind everything, from the top left corner. */
export function skyStars(width: number, height: number, count = 40): Star[] {
  const rnd = random(7);
  return Array.from({ length: count }, () => ({ x: rnd() * width, y: rnd() * 1.12 * height, size: rnd() < 0.15 ? 2 : 1 }));
}

/** Four spiral arms around the centre. Each colour is one of the month's transactions; the rest are plain stars. */
export function armStars(R: number, colors: string[], count = 120): Star[] {
  const rnd = random(11);
  const every = Math.max(1, Math.floor(count / Math.max(1, colors.length)));
  return Array.from({ length: count }, (_, n) => {
    const along = rnd();
    const angle = ((n % 4) * Math.PI) / 2 + along * 4.2 + (rnd() - 0.5) * 0.5;
    const r = R * (0.34 + along * 0.78) * (1 + (rnd() - 0.5) * 0.12);
    const size = rnd() < 0.08 ? 4 : rnd() < 0.3 ? 2.6 : 1.6;
    return { x: Math.cos(angle) * r, y: Math.sin(angle) * r, size, color: n % every === 0 ? colors[n / every] : undefined };
  });
}

/** Where a planet is after `turns` whole turns (a fraction is part of one), seen from the side: `squash` is 1 from above, 0 edge-on. `front` is the near half. */
export function planetSpot(p: Pick<Planet, "radius" | "start">, turns: number, squash: number) {
  const angle = (turns + p.start / 360) * 2 * Math.PI;
  return { x: p.radius * Math.cos(angle), y: p.radius * Math.sin(angle) * squash, front: Math.sin(angle) > 0 };
}
