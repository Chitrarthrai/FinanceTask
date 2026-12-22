import type { CategorySpend, Transaction } from "@financetask/api";

const RING = [0.42, 0.58, 0.74, 0.9];
const SECONDS = [44, 66, 92, 130];

export interface Planet extends CategorySpend {
  /** Share of the limit used; null without a limit. */
  share: number | null;
  /** Different days with spending here. */
  days: number;
  radius: number;
  seconds: number;
  start: number;
  size: number;
}

/** The eight biggest categories; the closer to its limit, the closer to the centre. Two share each ring, on opposite sides. */
export function planets(rows: CategorySpend[], transactions: Transaction[], width: number, R: number): Planet[] {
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
        radius: Math.round(R * RING[ring]),
        seconds: SECONDS[ring],
        start: ring * 47 + (i % 2) * 180 + 20,
        size: Math.round((10 + Math.sqrt(r.amount / max) * 16) * (width / 360)),
      };
    });
}

/** Always the same sky for the same size. */
function random(seed: number) {
  let s = seed;
  return () => (s = (s * 9301 + 49297) % 233280) / 233280;
}
const dot = (x: number, y: number, size: number, color: string) =>
  `${x.toFixed(1)}px ${y.toFixed(1)}px 0 ${((size - 1) / 2).toFixed(1)}px ${color}${size > 3 ? `, ${x.toFixed(1)}px ${y.toFixed(1)}px 8px ${((size - 1) / 2).toFixed(1)}px ${color}` : ""}`;

/** Star layers as box-shadow lists: a few elements that twinkle in turn, not one element per star. */
export function sky(width: number, height: number, count = 40): string[] {
  const rnd = random(7);
  const layers: string[][] = [[], []];
  for (let i = 0; i < count; i++) layers[i % 2].push(dot(rnd() * width, rnd() * 1.12 * height, rnd() < 0.15 ? 2 : 1, "var(--star)"));
  return layers.map((l) => l.join(", "));
}

/** Four spiral arms. Each colour is one of the month's transactions; the rest are plain stars. */
export function arms(R: number, colors: string[], count = 120): string[] {
  const rnd = random(11);
  const layers: string[][] = [[], [], [], []];
  const every = Math.max(1, Math.floor(count / Math.max(1, colors.length)));
  for (let n = 0; n < count; n++) {
    const along = rnd();
    const angle = ((n % 4) * Math.PI) / 2 + along * 4.2 + (rnd() - 0.5) * 0.5;
    const r = R * (0.34 + along * 0.78) * (1 + (rnd() - 0.5) * 0.12);
    const size = rnd() < 0.08 ? 4 : rnd() < 0.3 ? 2.6 : 1.6;
    const color = n % every === 0 ? colors[n / every] : undefined;
    layers[Math.floor(n / 4) % 4].push(dot(Math.cos(angle) * r, Math.sin(angle) * r, size, color ?? "var(--star-dim)"));
  }
  return layers.map((l) => l.join(", "));
}
