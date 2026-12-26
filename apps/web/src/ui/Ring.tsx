import type { ReactNode } from "react";

/** How much of a limit is used. The number beside it says the same, so it is only decoration to a screen reader. */
export function Ring({ share, color, size = 36, children }: { share: number | null; color: string; size?: number; children?: ReactNode }) {
  const r = 16, around = 2 * Math.PI * r;
  return (
    <span className="relative grid flex-none place-items-center" style={{ width: size, height: size }} aria-hidden="true">
      <svg viewBox="0 0 36 36" className="absolute inset-0 -rotate-90">
        <circle cx="18" cy="18" r={r} fill="none" stroke="var(--track)" strokeWidth="3" />
        {share !== null && share > 0 && <circle cx="18" cy="18" r={r} fill="none" stroke={color} strokeWidth="3" strokeLinecap="round" strokeDasharray={`${Math.min(1, share) * around} ${around}`} />}
      </svg>
      {children}
    </span>
  );
}
