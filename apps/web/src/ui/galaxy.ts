import { armStars, skyStars, type Star } from "@financetask/core";

export { planets, type Planet } from "@financetask/core";

const dot = ({ x, y, size }: Star, color: string) =>
  `${x.toFixed(1)}px ${y.toFixed(1)}px 0 ${((size - 1) / 2).toFixed(1)}px ${color}${size > 3 ? `, ${x.toFixed(1)}px ${y.toFixed(1)}px 8px ${((size - 1) / 2).toFixed(1)}px ${color}` : ""}`;
/** Star layers as box-shadow lists: a few elements that twinkle in turn, not one element per star. */
const layers = (stars: Star[], count: number, plain: string, layer: (n: number) => number) =>
  Array.from({ length: count }, (_, l) => stars.filter((_, n) => layer(n) === l).map((s) => dot(s, s.color ?? plain)).join(", "));

export const sky = (width: number, height: number) => layers(skyStars(width, height), 2, "var(--star)", (n) => n % 2);
/** Four spiral arms. Each colour is one of the month's transactions; the rest are plain stars. */
export const arms = (R: number, colors: string[]) => layers(armStars(R, colors), 4, "var(--star-dim)", (n) => Math.floor(n / 4) % 4);
