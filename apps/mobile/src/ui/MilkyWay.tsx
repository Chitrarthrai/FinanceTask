import type { CategorySpend, Transaction } from "@financetask/api";
import { armStars, formatMoneyShort, percentOf, planets, planetSpot, skyStars, type CurrencyCode, type HeroState, type Planet, type Star } from "@financetask/core";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Animated, Easing, PanResponder, StyleSheet, View, type GestureResponderEvent } from "react-native";
import Svg, { Circle, Defs, Ellipse, G, Path, RadialGradient, Stop } from "react-native-svg";
import { hideAmounts, usePrivacy } from "../lib/prefs";
import { Button, Card, T } from "./kit";
import { Orb } from "./Orb";
import { useCategoryColor, useColor, useReducedMotion, useScheme } from "./theme";

/** Everything hangs on one clock: a full round lasts six minutes, and each ring makes whole turns in it, the inner ones faster. */
const ROUND = 360_000;
const LAPS = [8, 5, 4, 3];
const STEPS = 48;
const AROUND = Array.from({ length: STEPS + 1 }, (_, i) => i / STEPS);
const FLAT = { dark: { star: "#EEE7DC", dim: "#EEE7DC", band: "#B7A8E0", core: "#E3B45C", much: 1 }, light: { star: "#4A4238", dim: "#8C8170", band: "#5B4B8A", core: "#C68A12", much: 0.6 } };
const squashAt = (tilt: number) => Math.cos((tilt * Math.PI) / 180);
const START = { turn: -12 / 360, tilt: 64 };
const REACH = 16;
const centred = (r: number) => ({ position: "absolute" as const, left: -r, top: -r, width: 2 * r, height: 2 * r });

/** Stars of one size and colour as one line of dots: a phone draws a few shapes much faster than two hundred. */
function dots(stars: Star[]) {
  const groups = new Map<string, { size: number; color: string | undefined; d: string }>();
  for (const s of stars) {
    const key = `${s.size}|${s.color}`, g = groups.get(key) ?? { size: s.size, color: s.color, d: "" };
    g.d += `M${s.x.toFixed(1)} ${s.y.toFixed(1)}h.01`;
    groups.set(key, g);
  }
  return [...groups.values()];
}
/** A spiral arm as one soft line. */
const spiral = (R: number, arm: number) => Array.from({ length: 25 }, (_, i) => {
  const along = i / 24, angle = (arm * Math.PI) / 2 + along * 4.2, r = R * (0.34 + along * 0.72);
  return `${i ? "L" : "M"}${(Math.cos(angle) * r).toFixed(1)} ${(Math.sin(angle) * r).toFixed(1)}`;
}).join(" ");
const arc = (r: number, from: number, to: number) => {
  const at = (deg: number) => `${(r * Math.cos((deg * Math.PI) / 180)).toFixed(1)} ${(r * Math.sin((deg * Math.PI) / 180)).toFixed(1)}`;
  return `M${at(from)} A${r} ${r} 0 ${to - from > 180 ? 1 : 0} 1 ${at(to)}`;
};

/**
 * The month as a Milky Way: today's orb in the centre, categories as planets, transactions as stars.
 * The phone's own animation thread does the turning. Drag sideways to turn or tip it, tap a planet for its numbers.
 */
export const MilkyWay = memo(function MilkyWay({ active = true, rows, transactions, colors, state, fill, dayOfMonth, currency, width, height = 260, onCategory }: {
  /** False while it waits out of sight: it stands still then. */
  active?: boolean;
  rows: CategorySpend[];
  transactions: Transaction[];
  /** Colour of each category, by id. */
  colors: Map<string, string | null>;
  state: HeroState;
  fill: number;
  dayOfMonth: number;
  currency: CurrencyCode;
  width: number;
  height?: number;
  onCategory: (id: string | null) => void;
}) {
  const still = useReducedMotion(), hidden = usePrivacy(), scheme = useScheme();
  const color = useColor(), paint = useCategoryColor();
  const R = Math.min(width * 0.96, height * 1.9) / 2;
  const list = useMemo(() => planets(rows, transactions, width, R), [rows, transactions, width, R]);
  const [openId, setOpenId] = useState<string | null | undefined>();
  const open = list.find((p) => p.id === openId);

  const clock = useRef(new Animated.Value(0)).current;
  const turn = useRef(new Animated.Value(START.turn)).current;
  const squash = useRef(new Animated.Value(squashAt(START.tilt))).current;
  /** The same three as numbers, right once `held` is done. */
  const now = useRef({ clock: 0, turn: START.turn, tilt: START.tilt });
  const moving = useRef(false), held = useRef(Promise.resolve()), last = useRef(0);

  /** Stops everything. The phone tells where it stopped a moment later: only then do the numbers count. */
  const hold = useCallback(() => {
    last.current += 1;
    if (!moving.current) return;
    moving.current = false;
    held.current = Promise.all([
      new Promise<void>((done) => clock.stopAnimation((v) => { now.current.clock = v; done(); })),
      new Promise<void>((done) => turn.stopAnimation((v) => { now.current.turn = v; done(); })),
    ]).then(() => undefined);
  }, [clock, turn]);
  /** Starts turning again, with the push of a flick if there was one. */
  const spin = useCallback((push = 0) => {
    const mine = ++last.current;
    void held.current.then(() => {
      if (mine !== last.current || moving.current) return;
      moving.current = true;
      const lap = (from: number) => {
        clock.setValue(from);
        Animated.timing(clock, { toValue: 1, duration: (1 - from) * ROUND, easing: Easing.linear, useNativeDriver: true, isInteraction: false }).start(({ finished }) => { if (finished && moving.current) lap(0); });
      };
      lap(now.current.clock);
      if (push) Animated.decay(turn, { velocity: push, deceleration: 0.9975, useNativeDriver: true, isInteraction: false }).start();
    });
  }, [clock, turn]);

  const isOpen = Boolean(open), stopped = still || isOpen || !active;
  const rest = useRef<(push?: number) => void>(() => undefined);
  rest.current = (push) => { if (!stopped) spin(push); };
  useEffect(() => {
    if (stopped) hold(); else spin();
    return hold;
  }, [stopped, spin, hold]);

  // A tap: the finger holds everything still, so the planet under it is where the numbers say.
  const down = useRef({ x: 0, y: 0 });
  const onTap = () => void held.current.then(() => {
    const hit = list
      .map((p) => { const s = planetSpot(p, now.current.clock * LAPS[p.ring] + now.current.turn, squashAt(now.current.tilt)); return { p, far: Math.hypot(s.x + width / 2 - down.current.x, s.y + height / 2 - down.current.y) - p.size / 2 }; })
      .filter((s) => s.far < REACH).sort((a, b) => a.far - b.far)[0]?.p;
    if (hit && hit.id !== openId) setOpenId(hit.id);
    else if (isOpen) setOpenId(undefined);
    else rest.current();
  });

  const from = useRef({ turn: 0, tilt: 0 });
  const pan = useMemo(() => {
    const letGo = (vx: number) => rest.current(Math.abs(vx) < 0.05 ? 0 : (-vx * 0.5) / 360);
    return PanResponder.create({
      // Sideways only: up and down still scrolls the page.
      onMoveShouldSetPanResponderCapture: (_, g) => Math.abs(g.dx) > 5 && Math.abs(g.dx) > Math.abs(g.dy),
      onPanResponderGrant: () => { hold(); from.current = { turn: now.current.turn, tilt: now.current.tilt }; },
      onPanResponderMove: (_, g) => {
        now.current.turn = from.current.turn - (g.dx * 0.5) / 360;
        now.current.tilt = Math.min(80, Math.max(20, from.current.tilt - g.dy * 0.4));
        turn.setValue(now.current.turn);
        squash.setValue(squashAt(now.current.tilt));
      },
      onPanResponderTerminationRequest: () => false,
      onPanResponderRelease: (_, g) => letGo(g.vx),
      onPanResponderTerminate: () => letGo(0),
    });
  }, [hold, squash, turn]);

  const moves = useMemo(() => list.map((p) => {
    const at = Animated.modulo(Animated.add(Animated.multiply(clock, LAPS[p.ring]), Animated.add(turn, p.start / 360)), 1);
    const sin = (f: number) => Math.sin(f * 2 * Math.PI);
    return {
      place: [
        { translateX: at.interpolate({ inputRange: AROUND, outputRange: AROUND.map((f) => p.radius * Math.cos(f * 2 * Math.PI)) }) },
        { translateY: Animated.multiply(at.interpolate({ inputRange: AROUND, outputRange: AROUND.map((f) => p.radius * sin(f)) }), squash) },
        { scale: at.interpolate({ inputRange: AROUND, outputRange: AROUND.map((f) => 1 + 0.12 * sin(f)) }) },
      ],
      near: at.interpolate({ inputRange: [0, 0.01, 0.49, 0.5, 1], outputRange: [0, 1, 1, 0, 0] }),
      // A name goes away while its planet is behind the orb.
      name: p.ring < 2 ? at.interpolate({ inputRange: [0, 0.6, 0.65, 0.85, 0.9, 1], outputRange: [1, 1, 0, 0, 1, 1] }) : 1,
      trail: [{ rotate: at.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "360deg"] }) }],
    };
  }), [list, clock, turn, squash]);
  const disc = useMemo(() => [{ rotate: Animated.add(clock, turn).interpolate({ inputRange: [0, 1], outputRange: ["0deg", "360deg"] }) }], [clock, turn]);

  const flat = FLAT[scheme];
  const spirals = useMemo(() => [0, 1, 2, 3].map((a) => spiral(R, a)).join(" "), [R]);
  const sky = useMemo(() => dots(skyStars(width, height)), [width, height]);
  const arms = useMemo(() => dots(armStars(R, transactions.filter((t) => t.type === "expense").slice(0, 120).map((t) => colors.get(t.categoryId ?? "") ?? ""))), [R, transactions, colors]);

  const money = (n: number) => { const text = formatMoneyShort(n, currency); return hidden ? hideAmounts(text) : text; };
  const use = (p: Planet) => (p.share === null ? "no limit set" : `${percentOf(p.amount, p.limit!)}% of ${money(p.limit!)}${p.share > 1 ? " · over limit" : p.share >= 0.85 ? " · near limit" : ""}`);
  const ball = (p: Planet) => {
    const r = p.size / 2, edge = p.share !== null && p.share >= 0.85, at = r + 8, c = paint(p.color), id = `p${p.id ?? "none"}`;
    return (
      <Svg width={2 * at} height={2 * at} viewBox={`${-at} ${-at} ${2 * at} ${2 * at}`} style={{ position: "absolute", left: -at, top: -at }}>
        <Defs>
          <RadialGradient id={`g${id}`}><Stop offset="0.4" stopColor={c} stopOpacity={0.5} /><Stop offset="1" stopColor={c} stopOpacity={0} /></RadialGradient>
          <RadialGradient id={id} cx="32%" cy="28%" r="80%"><Stop offset="0" stopColor="#fff" /><Stop offset="0.36" stopColor={c} /><Stop offset="0.68" stopColor={c} /><Stop offset="1" stopColor="#000" stopOpacity={0.75} /></RadialGradient>
        </Defs>
        <Circle r={at} fill={`url(#g${id})`} />
        <Circle r={r} fill={c} />
        <Circle r={r} fill={`url(#${id})`} />
        {(edge || p === open) && <Circle r={r + 2} fill="none" stroke={color(p === open ? "text" : "warning")} strokeWidth={2} />}
      </Svg>
    );
  };
  const name = (p: Planet) => <T numberOfLines={1} font="semibold" className="text-text" style={{ position: "absolute", left: -60, width: 120, top: p.size / 2 + 3, textAlign: "center", fontSize: 11, lineHeight: 14, textShadowColor: color("bg"), textShadowRadius: 5 }}>{p.name}</T>;
  const named = (p: Planet, i: number) => i < 3 || p === open;
  const big = R * 1.12;

  return (
    <View className="w-full items-center gap-s3">
      <View {...pan.panHandlers} testID="milky-way" style={{ width, height }}>
        <View
          style={{ width, height }} onStartShouldSetResponder={() => true}
          onResponderGrant={(e: GestureResponderEvent) => { down.current = { x: e.nativeEvent.locationX, y: e.nativeEvent.locationY }; hold(); }}
          onResponderTerminationRequest={() => true} onResponderTerminate={() => rest.current()} onResponderRelease={onTap}
        >
          <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={StyleSheet.absoluteFill}>
              <Svg width={width} height={height}>
                <Defs><RadialGradient id="band"><Stop offset="0" stopColor={flat.band} stopOpacity={0.2 * flat.much} /><Stop offset="1" stopColor={flat.band} stopOpacity={0} /></RadialGradient></Defs>
                <Ellipse cx={width / 2} cy={height / 2} rx={width * 0.6} ry={height * 0.2} fill="url(#band)" transform={`rotate(-14 ${width / 2} ${height / 2})`} />
                {sky.map((s) => <Path key={s.size} d={s.d} stroke={flat.star} strokeWidth={s.size} strokeLinecap="round" opacity={0.7} />)}
              </Svg>
            </View>
            <View style={{ position: "absolute", left: width / 2, top: height / 2, width: 0, height: 0 }}>
              {/* The tilt has a layer of its own: Android can't flatten and turn one view at the same time. */}
              <Animated.View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={{ position: "absolute", width: 0, height: 0, transform: [{ scaleY: squash }] }}>
              <Animated.View style={[centred(big), { transform: disc }]}>
                <Svg width={2 * big} height={2 * big} viewBox={`${-big} ${-big} ${2 * big} ${2 * big}`}>
                  <Defs><RadialGradient id="core"><Stop offset="0" stopColor={flat.core} stopOpacity={0.3 * flat.much} /><Stop offset="1" stopColor={flat.core} stopOpacity={0} /></RadialGradient></Defs>
                  <Circle r={R * 0.75} fill="url(#core)" />
                  <G fill="none" stroke={flat.band} strokeLinecap="round" strokeLinejoin="round">{[0.36, 0.3, 0.24, 0.18, 0.12, 0.06].map((w) => <Path key={w} d={spirals} strokeWidth={R * w} strokeOpacity={0.026 * flat.much} />)}</G>
                  {[0.42, 0.58, 0.74, 0.9].map((f) => <Circle key={f} r={R * f} fill="none" stroke={color("borderStrong")} strokeOpacity={0.5} />)}
                  <Circle r={R * 1.06} fill="none" stroke={color("borderStrong")} strokeOpacity={0.5} strokeDasharray={[4, 5]} />
                  {arms.map((s) => <Path key={`${s.size}|${s.color}`} d={s.d} stroke={s.color === undefined ? flat.dim : paint(s.color || null)} strokeWidth={s.size} strokeLinecap="round" opacity={s.color === undefined ? 0.6 : 1} />)}
                </Svg>
              </Animated.View>
              {/* Two planets share a ring and its speed, so their trails are one picture. */}
              {list.map((first, i) => {
                if (i % 2) return null;
                const r = first.radius + 2;
                return (
                  <Animated.View key={`t${first.ring}`} style={[centred(r), { transform: moves[i].trail }]}>
                    <Svg width={2 * r} height={2 * r} viewBox={`${-r} ${-r} ${2 * r} ${2 * r}`}>
                      {list.slice(i, i + 2).map((p) => {
                        const sweep = Math.min(200, (p.days / dayOfMonth) * 200), at = p.start - first.start;
                        return sweep > 0 && [1, 2, 3, 4].map((n) => <Path key={`${p.id}${n}`} d={arc(p.radius, at - (sweep * n) / 4, at - (sweep * (n - 1)) / 4)} fill="none" stroke={paint(p.color)} strokeWidth={3} strokeOpacity={0.85 * (1 - (n - 1) / 4)} />);
                      })}
                    </Svg>
                  </Animated.View>
                );
              })}
              </Animated.View>
              {list.map((p, i) => {
                const at = p.size / 2 + REACH;
                return (
                  <Animated.View key={p.id ?? "none"} style={{ position: "absolute", width: 0, height: 0, transform: moves[i].place }}>
                    {ball(p)}
                    <View
                      accessible accessibilityRole="button" accessibilityState={{ expanded: p === open }} accessibilityActions={[{ name: "activate" }]} onAccessibilityAction={() => setOpenId(p === open ? undefined : p.id)}
                      accessibilityLabel={`${p.name}, ${money(p.amount)}, ${use(p)}, on ${p.days} ${p.days === 1 ? "day" : "days"}`} style={centred(at)}
                    />
                  </Animated.View>
                );
              })}
              <View style={{ position: "absolute", left: -R * 0.28, top: -R * 0.28 }}><Orb state={state} fill={fill} size={R * 0.56} /></View>
              {/* The same planets once more over the orb, seen only while they pass in front of it. */}
              {list.map((p, i) => (
                <Animated.View key={`f${p.id}`} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={{ position: "absolute", width: 0, height: 0, opacity: moves[i].near, transform: moves[i].place }}>
                  {ball(p)}
                </Animated.View>
              ))}
              {list.map((p, i) => named(p, i) && (
                <Animated.View key={`n${p.id}`} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={{ position: "absolute", width: 0, height: 0, opacity: moves[i].name, transform: moves[i].place }}>{name(p)}</Animated.View>
              ))}
            </View>
          </View>
        </View>
      </View>
      {open ? (
        <Card className="w-full gap-s1">
          <View accessible accessibilityLiveRegion="polite">
            <T font="semibold" className="text-small text-text2">{open.name}</T>
            <T font="number" className="text-h3 text-text">{money(open.amount)}</T>
            <T className="text-small text-text2">{use(open)}</T>
          </View>
          {open.share !== null && <View className="h-2 overflow-hidden rounded-full bg-border"><View className="h-2 rounded-full" style={{ width: `${Math.min(100, open.share * 100)}%`, backgroundColor: color(open.share > 1 ? "danger" : open.share >= 0.85 ? "warning" : "primary") }} /></View>}
          <Button kind="text" label={`See ${open.name} transactions`} onPress={() => onCategory(open.id)} />
        </Card>
      ) : (
        <T className="text-center text-caption text-text2">{list.length ? "Bigger: more spent. Nearer: closer to its limit." : "Nothing orbiting yet. Each category you spend on becomes a planet."}</T>
      )}
    </View>
  );
});
