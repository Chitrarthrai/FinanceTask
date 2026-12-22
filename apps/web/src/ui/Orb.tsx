import { useId } from "react";
import type { HeroState } from "@financetask/core";
import { usePrefs } from "../lib/prefs";

const LIQUID: Record<HeroState, [string, string]> = {
  normal: ["var(--liquid-1)", "var(--liquid-2)"],
  warm: ["#F0C46E", "#B07A12"],
  over: ["#F0927A", "#8E2E1A"],
  exhausted: ["#F0927A", "#8E2E1A"],
  setup: ["#968C7C", "#4A4238"],
};
const TONE: Record<HeroState, string> = {
  normal: "var(--color-primary)",
  warm: "var(--color-warning)",
  over: "var(--color-danger)",
  exhausted: "var(--color-warning)",
  setup: "var(--color-muted)",
};
const reducedMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

/** The allowance orb: liquid level = what is left today. A flat ring under reduced motion. */
export function Orb({ state, fill, size = 220 }: { state: HeroState; fill: number; size?: number }) {
  const id = useId();
  const [{ visuals }] = usePrefs();
  const url = (name: string) => `url(#${name}${id})`;
  const percent = Math.round(fill * 100);
  const label = {
    normal: `Allowance orb, ${percent}% left`,
    warm: `Allowance orb, only ${percent}% left`,
    over: "Allowance orb, empty: over today's allowance",
    exhausted: "Allowance orb, empty: this month's pocket money is used up",
    setup: "Allowance not set up yet",
  }[state];
  const svg = { width: size, height: size, viewBox: "0 0 200 200", role: "img", "aria-label": label, className: "flex-none overflow-visible" };

  if (visuals === "off" || reducedMotion()) {
    const around = 2 * Math.PI * 80;
    return (
      <svg {...svg}>
        <circle cx="100" cy="100" r="80" fill="none" stroke="var(--track)" strokeWidth="16" />
        {fill > 0 && (
          <circle cx="100" cy="100" r="80" fill="none" stroke={TONE[state]} strokeWidth="16" strokeLinecap="round" strokeDasharray={`${around * fill} ${around}`} transform="rotate(-90 100 100)" />
        )}
        <text x="100" y="109" textAnchor="middle" fill="var(--color-text)" className="num" fontWeight="700" fontSize="26">{percent}%</text>
      </svg>
    );
  }

  const surface = 174 - Math.max(fill, state === "over" ? 0.04 : 0) * 172;
  return (
    <svg {...svg}>
      <defs>
        <radialGradient id={`shine${id}`} cx="34%" cy="28%" r="78%">
          <stop offset="0" stopColor="#fff" stopOpacity=".42" />
          <stop offset=".45" stopColor="#fff" stopOpacity=".06" />
          <stop offset="1" stopColor="#000" stopOpacity=".38" />
        </radialGradient>
        <linearGradient id={`liquid${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={LIQUID[state][0]} />
          <stop offset="1" stopColor={LIQUID[state][1]} />
        </linearGradient>
        <radialGradient id={`halo${id}`}>
          <stop offset=".72" stopColor={TONE[state]} stopOpacity="0" />
          <stop offset=".86" stopColor={TONE[state]} stopOpacity=".35" />
          <stop offset="1" stopColor={TONE[state]} stopOpacity="0" />
        </radialGradient>
        <clipPath id={`bowl${id}`}><circle cx="100" cy="100" r="86" /></clipPath>
      </defs>
      <circle className="glow" cx="100" cy="100" r="112" fill={url("halo")} />
      <circle cx="100" cy="100" r="86" fill="var(--bowl)" />
      <g clipPath={url("bowl")}>
        {(fill > 0 || state === "over") && (
          <g className="level" style={{ transform: `translateY(${surface}px)` }}>
            <path className="wave-back" d="M-200 8 Q-175 0 -150 8 T-100 8 T-50 8 T0 8 T50 8 T100 8 T150 8 T200 8 T250 8 T300 8 V260 H-200 Z" fill={url("liquid")} opacity=".5" />
            <path className="wave-front" d="M-200 12 Q-175 22 -150 12 T-100 12 T-50 12 T0 12 T50 12 T100 12 T150 12 T200 12 T250 12 T300 12 V260 H-200 Z" fill={url("liquid")} />
          </g>
        )}
        {state === "over" && (
          <g className="glow" stroke="#F0927A" strokeWidth="2.2" fill="none" strokeLinecap="round" style={{ filter: "drop-shadow(0 0 4px #F0927A)" }}>
            <path d="M100 20 L92 52 L108 70 L96 98 L112 122" />
            <path d="M108 70 L132 80" />
            <path d="M96 98 L70 112" />
          </g>
        )}
      </g>
      <circle cx="100" cy="100" r="86" fill={url("shine")} stroke="#fff" strokeOpacity=".22" strokeWidth="1.2" />
      <ellipse cx="70" cy="56" rx="28" ry="13" fill="#fff" opacity=".32" transform="rotate(-32 70 56)" />
      {state === "exhausted" && (
        <circle className="glow" cx="100" cy="100" r="98" fill="none" stroke="#E3B45C" strokeWidth="5" strokeDasharray="14 8" style={{ filter: "drop-shadow(0 0 8px #E3B45C)" }} />
      )}
      {state === "setup" && <circle cx="100" cy="100" r="96" fill="none" stroke="var(--color-muted)" strokeWidth="2" strokeDasharray="4 8" />}
    </svg>
  );
}
