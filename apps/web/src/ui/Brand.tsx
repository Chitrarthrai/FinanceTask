/** The orbit mark. */
export function Brand({ size = 40 }: { size?: number }) {
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} aria-hidden="true" className="flex-none overflow-visible">
      <defs>
        <radialGradient id="brand-shine" cx="34%" cy="28%" r="80%">
          <stop offset="0" stopColor="#fff" stopOpacity=".55" />
          <stop offset=".5" stopColor="#fff" stopOpacity=".05" />
          <stop offset="1" stopColor="#000" stopOpacity=".35" />
        </radialGradient>
        <linearGradient id="brand-liquid" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--liquid-1)" />
          <stop offset="1" stopColor="var(--liquid-2)" />
        </linearGradient>
        <clipPath id="brand-clip"><circle cx="50" cy="50" r="24" /></clipPath>
      </defs>
      <g transform="rotate(-22 50 50)">
        <ellipse cx="50" cy="50" rx="45" ry="13" fill="none" stroke="var(--color-text)" strokeWidth="3.2" opacity=".55" />
        <circle cx="13" cy="44" r="5" fill="var(--color-category-1)" />
      </g>
      <circle cx="50" cy="50" r="24" fill="var(--track)" />
      <path clipPath="url(#brand-clip)" d="M20 52 Q32 46 44 52 T68 52 T92 52 V80 H20 Z" fill="url(#brand-liquid)" />
      <circle cx="50" cy="50" r="24" fill="url(#brand-shine)" />
      <g transform="rotate(-22 50 50)">
        <path d="M5 50 A45 13 0 0 0 95 50" fill="none" stroke="var(--color-text)" strokeWidth="3.2" strokeLinecap="round" />
        <circle cx="74" cy="61.4" r="6.5" fill="var(--color-category-2)" />
        <circle cx="93" cy="53" r="3.6" fill="var(--color-category-5)" />
      </g>
    </svg>
  );
}
