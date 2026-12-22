import type { LocalDate } from "./dates";
import type { HeroState } from "./hero";
import type { TimelineDay } from "./timeline";

export type Mood = "calm" | "streak" | "warm" | "over" | "exhausted";

/** How today is going, for the Money theme's background. */
export function moodOf(state: HeroState, timeline: TimelineDay[], today: LocalDate): Mood {
  if (state === "warm" || state === "over" || state === "exhausted") return state;
  if (state === "setup") return "calm";
  const closed = timeline.filter((d) => d.date < today).slice(-3);
  return closed.length === 3 && closed.every((d) => (d.spent ?? 0) <= d.allowance) ? "streak" : "calm";
}
