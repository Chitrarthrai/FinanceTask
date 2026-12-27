import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";
import type { CategorySpend, Transaction } from "@financetask/api";
import { formatMoneyShort, percentOf, type CurrencyCode, type HeroState } from "@financetask/core";
import { Link } from "react-router-dom";
import { categoryColor } from "../lib/format";
import { reducedMotion, usePrefs } from "../lib/prefs";
import { arms, planets, sky, type Planet } from "./galaxy";
import { Orb } from "./Orb";

const px = (n: number) => `${n}px`;
/** Everything facing the viewer is drawn this much bigger and scaled back down: browsers draw moving 3D layers at 1x, which blurs them on sharp screens. */
const SHARP = 3;
/** How far a pinch comes in. */
const CLOSEST = 2.5;
/** Room for the glow around a planet, which also makes it easier to tap. */
const GLOW = 14;
/** A square of side 2r centred on the origin. */
const disc = (r: number): CSSProperties => ({ left: -r, top: -r, width: 2 * r, height: 2 * r });

/**
 * The month as a Milky Way: today's orb in the centre, categories as planets, transactions as stars.
 * CSS does the turning, so nothing runs in JavaScript while it idles. Drag, flick or use the arrow keys to turn it; pinch, or press + and −, to come closer.
 */
export function MilkyWay({ below, rows, transactions, colors, state, fill, dayOfMonth, currency, width = 320, height = 260 }: {
  /** The opened planet's card goes under the picture, not beside it. */
  below?: boolean;
  rows: CategorySpend[];
  transactions: Transaction[];
  /** Colour of each category, by id. */
  colors: Map<string, string | null>;
  state: HeroState;
  fill: number;
  dayOfMonth: number;
  currency: CurrencyCode;
  width?: number;
  height?: number;
}) {
  const [{ visuals }] = usePrefs();
  const still = visuals !== "full" || reducedMotion();
  const R = Math.min(width * 0.96, height * 1.9) / 2;
  const list = useMemo(() => planets(rows, transactions, width, R), [rows, transactions, width, R]);
  const stars = useMemo(() => ({
    sky: sky(width, height),
    arms: arms(R, transactions.filter((t) => t.type === "expense").slice(0, 120).map((t) => categoryColor(colors.get(t.categoryId ?? "") ?? null))),
  }), [width, height, R, transactions, colors]);

  const scene = useRef<HTMLDivElement>(null);
  const view = useRef({ tilt: 64, turn: -12 });
  const drag = useRef<{ x: number; y: number; at: number; speed: number; moved: boolean } | null>(null);
  const frame = useRef(0);
  const zoom = useRef(1), fingers = useRef(new Map<number, { x: number; y: number }>()), pinch = useRef<{ apart: number; zoom: number } | null>(null);
  const [near, setNear] = useState(false);
  const zoomTo = useCallback((z: number) => {
    zoom.current = Math.min(CLOSEST, Math.max(1, z));
    scene.current?.style.setProperty("--zoom", String(zoom.current));
    setNear(zoom.current > 1.01);
  }, []);
  // A pinch on a trackpad comes as a wheel with Ctrl. React's own listener can't keep the page from zooming.
  useEffect(() => {
    const el = scene.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => { if (e.ctrlKey) { e.preventDefault(); zoomTo(zoom.current * Math.exp(-e.deltaY / 100)); } };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [zoomTo, visuals]);
  const apart = () => { const [a, b] = [...fingers.current.values()]; return Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)); };
  const [openId, setOpenId] = useState<string | null | undefined>();
  const [jig, setJig] = useState(false);
  const open = list.find((p) => p.id === openId);

  // A new or changed amount gives the system a shake.
  const total = rows.reduce((s, r) => s + r.amount, 0);
  const [shaken, setShaken] = useState(total);
  if (shaken !== total) { setShaken(total); setJig(true); }
  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  const look = (turn: number, tilt = view.current.tilt) => {
    view.current = { turn, tilt: Math.min(80, Math.max(20, tilt)) };
    scene.current?.style.setProperty("--turn", `${view.current.turn}deg`);
    scene.current?.style.setProperty("--pitch", `${view.current.tilt}deg`);
  };
  const onDown = (e: PointerEvent) => {
    cancelAnimationFrame(frame.current);
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (fingers.current.size === 2) { drag.current = null; pinch.current = { apart: apart(), zoom: zoom.current }; return; }
    if (fingers.current.size > 2) return;
    drag.current = { x: e.clientX, y: e.clientY, at: e.timeStamp, speed: 0, moved: false };
  };
  const onMove = (e: PointerEvent) => {
    if (fingers.current.has(e.pointerId)) fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch.current) {
      scene.current?.setPointerCapture?.(e.pointerId); // so no planet opens under a finger that lets go
      zoomTo(pinch.current.zoom * (apart() / pinch.current.apart));
      return;
    }
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (!d.moved) {
      if (Math.hypot(dx, dy) < 5) return; // still a tap
      d.moved = true;
      scene.current?.setPointerCapture?.(e.pointerId);
    }
    if (still) {
      const steps = Math.trunc(dx / 30);
      if (steps) { look(view.current.turn - steps * 15); d.x += steps * 30; }
      return;
    }
    const ms = Math.max(1, e.timeStamp - d.at);
    look(view.current.turn - dx * 0.5, view.current.tilt - dy * 0.4);
    Object.assign(d, { x: e.clientX, y: e.clientY, at: e.timeStamp, speed: (-dx * 0.5) / ms });
  };
  const lift = (e: PointerEvent) => { fingers.current.delete(e.pointerId); if (fingers.current.size < 2) pinch.current = null; };
  const onUp = (e: PointerEvent) => {
    lift(e);
    const d = drag.current;
    drag.current = null;
    if (!d?.moved || still || e.timeStamp - d.at > 80 || Math.abs(d.speed) < 0.02) return;
    let last = performance.now();
    let speed = d.speed;
    const glide = (now: number) => { // a flick fades out over about 1.5 s
      const ms = Math.min(64, now - last);
      last = now;
      look(view.current.turn + speed * ms);
      speed *= Math.exp(-ms / 400);
      if (Math.abs(speed) > 0.004) frame.current = requestAnimationFrame(glide);
    };
    frame.current = requestAnimationFrame(glide);
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      look(view.current.turn + (e.key === "ArrowRight" ? -15 : 15));
    } else if (!e.ctrlKey && !e.metaKey && (e.key === "+" || e.key === "=" || e.key === "-")) zoomTo(zoom.current * (e.key === "-" ? 1 / 1.25 : 1.25));
    else if (e.key === "0" && near) zoomTo(1);
    else if (e.key === "Escape" && open) setOpenId(undefined);
  };

  const money = (n: number) => formatMoneyShort(n, currency);
  const use = (p: Planet) => (p.share === null ? "no limit set" : `${percentOf(p.amount, p.limit!)}% of ${money(p.limit!)}${p.share > 1 ? " · over limit" : p.share >= 0.85 ? " · near limit" : ""}`);
  const card = open && (
    <div className={`glass-overlay z-[1] flex w-full max-w-[220px] flex-col gap-1 p-3.5 ${below ? "" : "xl:absolute xl:right-0 xl:top-full xl:mt-4"}`} role="status">
      <span className="text-caption font-semibold text-text2">{open.name}</span>
      <b className="num amt text-[22px]">{money(open.amount)}</b>
      <span className="amt text-caption text-text2">{use(open)}</span>
      {open.share !== null && <span className="h-1.5 overflow-hidden rounded-full bg-(--track)" aria-hidden="true"><span className="block h-full rounded-full" style={{ width: `${Math.min(100, open.share * 100)}%`, background: open.share > 1 ? "var(--color-danger)" : open.share >= 0.85 ? "var(--color-warning)" : "var(--color-primary)" }} /></span>}
      <Link className="link mt-1" to={`/transactions?category=${open.id ?? "none"}`}>See {open.name} transactions</Link>
    </div>
  );

  if (visuals === "off") {
    return (
      <div className="relative flex w-full flex-col items-center gap-3">
        <ol className="w-full max-w-[320px] text-[13px]" aria-label="Categories, closest to their limit first">
          {list.map((p) => <li key={p.id} className="flex justify-between gap-3 border-t border-border py-1.5"><span className="truncate">{p.name}</span><span className="amt text-text2">{money(p.amount)} · {use(p)}</span></li>)}
        </ol>
      </div>
    );
  }

  const sun = Math.round(R * 0.56);
  return (
    <div className="relative flex w-full flex-col items-center gap-3">
      <div
        ref={scene} role="group" aria-label="Milky Way: this month's categories around today's money. Arrow keys turn it, plus and minus zoom." data-still={still} data-jig={jig} data-open={Boolean(open)} data-near={near}
        className="milky" style={{ width, height, "--pitch": "64deg", "--turn": "-12deg" } as CSSProperties}
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={(e) => { lift(e); drag.current = null; }} onPointerLeave={(e) => { if (!e.currentTarget.hasPointerCapture?.(e.pointerId)) lift(e); }} onKeyDown={onKeyDown}
        onAnimationEnd={(e) => e.animationName === "milky-jig" && setJig(false)}
      >
        <div className="milky-sky" aria-hidden="true">
          <span className="milky-band" />
          {stars.sky.map((s, i) => <i key={i} className="star" style={{ boxShadow: s, animationDelay: `${-i * 2.5}s` }} />)}
        </div>
        <div className="milky-plane">
          <div className="milky-turn" style={{ "--d": "360s" } as CSSProperties} aria-hidden="true">
            <span className="milky-glow" style={disc(R * 0.75)} />
            <span className="milky-arms" style={disc(R * 1.06)} />
            {stars.arms.map((s, i) => <i key={i} className="star" style={{ boxShadow: s, animationDelay: `${-i * 1.25}s` }} />)}
          </div>
          {[0.42, 0.58, 0.74, 0.9].map((f) => <span key={f} className="milky-ring" style={disc(R * f)} aria-hidden="true" />)}
          <span className="milky-ring border-dashed" style={disc(R * 1.06)} aria-hidden="true" />
          <div className="milky-face"><div className="pointer-events-none absolute" style={{ left: (-sun / 2) * SHARP, top: (-sun / 2) * SHARP }}><Orb state={state} fill={fill} size={sun * SHARP} /></div></div>
          {list.map((p, i) => {
            const color = categoryColor(p.color);
            const sweep = Math.min(200, (p.days / dayOfMonth) * 200);
            return (
              <div key={p.id ?? "none"} className="absolute" style={{ transform: `rotateZ(${p.start}deg)` }}>
                <div className="milky-turn" style={{ "--d": `${p.seconds}s` } as CSSProperties}>
                  <span className="milky-trail" aria-hidden="true" style={{ ...disc(p.radius), background: `conic-gradient(from ${90 - sweep}deg, transparent 0deg, ${color} ${sweep}deg, transparent ${sweep + 0.5}deg)` }} />
                  <div style={{ transform: `translateX(${px(p.radius)})` }}>
                    <div className="milky-turn back" style={{ "--d": `${p.seconds}s` } as CSSProperties}>
                      <div style={{ transform: `rotateZ(${-p.start}deg)` }}>
                        <div className="milky-face">
                          <button
                            type="button" className="planet" aria-expanded={open === p} aria-label={`${p.name}, ${money(p.amount)}, ${use(p)}, on ${p.days} ${p.days === 1 ? "day" : "days"}`}
                            style={{ ...disc((p.size / 2 + GLOW) * SHARP), padding: GLOW * SHARP, "--c": color, "--edge": p.share !== null && p.share >= 0.85 ? "var(--color-warning)" : "transparent" } as CSSProperties}
                            onClick={() => setOpenId(open === p ? undefined : p.id)}
                          ><i /></button>
                          {(i < 3 || open === p) && <span className="planet-name" style={{ top: (p.size / 2 + 4) * SHARP }} aria-hidden="true">{p.name}</span>}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
      {near && <button type="button" className="btn btn-text" onClick={() => { zoomTo(1); scene.current?.querySelector<HTMLElement>(".planet")?.focus(); }}>Back to full view</button>}
      {card}
      {list.length === 0 && <p className="text-center text-[13px] text-text2">Nothing orbiting yet. Each category you spend on becomes a planet.</p>}
    </div>
  );
}
