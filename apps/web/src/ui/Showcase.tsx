import { Orb } from "./Orb";

const PLANETS = [[30, 1, 0], [30, 2, 200], [48, 3, 80], [48, 4, 250], [66, 5, 20], [66, 6, 150], [84, 7, 110], [84, 8, 300]];

/** Four slides about the app, with sample figures. Only the first shows when motion is off. */
export function Showcase() {
  return (
    <div className="glass p-4" style={{ borderRadius: 32 }} role="group" aria-label="What FinanceTask shows">
      <div className="relative h-[380px]">
        <Slide at={0} title="Know what you can spend today" note="₹416.36 left of ₹836.36"><Orb state="normal" fill={0.5} size={208} /></Slide>
        <Slide at={1} title="See where it went" note="8 categories in orbit · ₹27,520">
          <svg width="230" height="230" viewBox="0 0 200 200" aria-hidden="true">
            <defs>
              <radialGradient id="show-sun" cx="34%" cy="28%" r="80%"><stop offset="0" stopColor="#fff" /><stop offset=".45" stopColor="var(--liquid-1)" /><stop offset="1" stopColor="var(--liquid-2)" /></radialGradient>
            </defs>
            <g transform="translate(0 40) scale(1 .6)">
              {[30, 48, 66, 84].map((r) => <circle key={r} cx="100" cy="100" r={r} fill="none" stroke="var(--color-borderStrong)" opacity=".55" />)}
              <g className="orbit">
                {PLANETS.map(([r, c, deg]) => <circle key={c} cx={100 + r * Math.cos((deg * Math.PI) / 180)} cy={100 + r * Math.sin((deg * Math.PI) / 180)} r={11 - c * 0.6} fill={`var(--color-category-${c})`} />)}
              </g>
            </g>
            <circle cx="100" cy="100" r="17" fill="url(#show-sun)" />
          </svg>
        </Slide>
        <Slide at={2} title="Go over, and it shows" note="−₹120 today · tomorrow adjusts to ₹824.36">
          <svg width="220" height="220" viewBox="0 0 200 200" aria-hidden="true" className="overflow-visible">
            <defs>
              <radialGradient id="show-hot" cx="35%" cy="30%" r="80%"><stop offset="0" stopColor="#F0C1A8" /><stop offset=".45" stopColor="#C8553D" /><stop offset="1" stopColor="#3A211B" /></radialGradient>
              <radialGradient id="show-halo"><stop offset=".7" stopColor="#F0927A" stopOpacity="0" /><stop offset=".85" stopColor="#F0927A" stopOpacity=".4" /><stop offset="1" stopColor="#F0927A" stopOpacity="0" /></radialGradient>
            </defs>
            <circle className="glow" cx="100" cy="100" r="104" fill="url(#show-halo)" />
            <path d="M100 22 A78 78 0 0 1 178 100 L132 96 L118 70 Z" fill="url(#show-hot)" transform="translate(10 -8)" />
            <path d="M100 22 A78 78 0 1 0 178 100 L132 96 L118 70 Z" fill="url(#show-hot)" />
            <g className="glow" stroke="#FFD8C8" strokeWidth="2" fill="none" strokeLinecap="round"><path d="M118 70 L104 98 L112 126 L96 150" /><path d="M104 98 L74 110" /><path d="M112 126 L140 138" /></g>
            <rect className="chunk" x="160" y="40" width="12" height="9" rx="2" fill="#C8553D" />
            <rect className="chunk" x="176" y="70" width="7" height="6" rx="2" fill="#E07A63" style={{ animationDelay: "-1.5s" }} />
            <rect className="chunk" x="150" y="22" width="6" height="5" rx="1" fill="#A93A22" style={{ animationDelay: "-2.6s" }} />
          </svg>
        </Slide>
        <Slide at={3} title="Close a day under budget, it heals" note="10 of 20 days closed under budget">
          <svg width="220" height="220" viewBox="0 0 200 200" aria-hidden="true" className="overflow-visible">
            <defs><radialGradient id="show-heal" cx="35%" cy="30%" r="80%"><stop offset="0" stopColor="#DCEDE7" /><stop offset=".45" stopColor="#3D7A6B" /><stop offset="1" stopColor="#1B2F2A" /></radialGradient></defs>
            <circle className="glow" cx="100" cy="100" r="96" fill="#7CC4B0" opacity=".18" />
            <circle cx="100" cy="100" r="78" fill="url(#show-heal)" />
            <path d="M118 70 L104 98 L112 126 L96 150" stroke="#9DC88A" strokeWidth="2" fill="none" opacity=".45" strokeLinecap="round" />
            <circle cx="58" cy="60" r="10" fill="#EBAAB7" opacity=".9" /><circle cx="146" cy="140" r="6" fill="#9DC88A" />
          </svg>
        </Slide>
      </div>
      <div className="mt-2 flex justify-center gap-1.5" aria-hidden="true">{[0, 1, 2, 3].map((i) => <span key={i} className="slide-dot" style={{ animationDelay: `${i * 6 - 24}s` }} />)}</div>
    </div>
  );
}

const Slide = ({ at, title, note, children }: { at: number; title: string; note: string; children: React.ReactNode }) => (
  <div className="slide" style={{ animationDelay: `${at * 6}s` }}>
    {children}
    <b className="font-display text-h2 font-semibold">{title}</b>
    <span className="text-caption text-text2">{note}</span>
  </div>
);
