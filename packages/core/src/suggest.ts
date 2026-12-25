/** Letters to add, drop, change or swap with a neighbour to get from `a` to `b`. */
function distance(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => Array.from({ length: b.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)));
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}

/** The word in `titles` that a search with a typing mistake probably meant, or null. */
export function closestWord(search: string, titles: string[]): { word: string; count: number } | null {
  const q = search.trim().toLowerCase();
  if (q.length < 3 || /^[\d.,₹\s]+$/.test(q)) return null;
  const allowed = q.length < 5 ? 1 : 2;
  let best: { word: string; off: number } | null = null;
  for (const word of titles.flatMap((t) => t.split(/[^\p{L}\p{N}]+/u))) {
    if (word.length < 3 || Math.abs(word.length - q.length) > allowed) continue;
    const off = distance(q, word.toLowerCase());
    if (off === 0) return null;
    if (off <= allowed && (!best || off < best.off)) best = { word, off };
  }
  if (!best) return null;
  const { word } = best;
  return { word, count: titles.filter((t) => t.toLowerCase().includes(word.toLowerCase())).length };
}
