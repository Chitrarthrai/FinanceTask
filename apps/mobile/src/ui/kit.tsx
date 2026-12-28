import { useEffect, useRef, type ReactNode, useState } from "react";
import { errorText } from "@financetask/core";
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View, type PressableProps, type TextInputProps, type TextProps, type ViewProps } from "react-native";
import Svg, { Path } from "react-native-svg";
import { hideAmounts, usePrivacy } from "../lib/prefs";
import { useColor } from "./theme";

/** Each weight is its own font file, so weight is a prop, not a class. */
const FONT = {
  regular: "Inter_400Regular",
  medium: "Inter_500Medium",
  semibold: "Inter_600SemiBold",
  display: "SpaceGrotesk_600SemiBold",
  number: "SpaceGrotesk_700Bold",
  numberLight: "SpaceGrotesk_400Regular",
} as const;

const covered = (c: ReactNode): ReactNode => (typeof c === "string" ? hideAmounts(c) : Array.isArray(c) ? c.map(covered) : c);

/** Android draws text without a colour in black, which nobody can read on a dark page. */
const COLOURED = /(^| )text-(text2?|muted|bg|primary|primaryOn|success|warning|danger)( |$)/;

/** All text goes through here, so hiding amounts reaches every page. */
export function T({ font = "regular", className = "", style, children, ...rest }: TextProps & { font?: keyof typeof FONT }) {
  const hidden = usePrivacy();
  return <Text {...rest} className={COLOURED.test(className) ? className : `text-text ${className}`} style={[{ fontFamily: FONT[font] }, font.startsWith("number") && { fontVariant: ["tabular-nums"] }, style]}>{hidden ? covered(children) : children}</Text>;
}

/** Cards are translucent but not blurred: blur is costly on Android. */
export const Card = ({ className = "", ...rest }: ViewProps) => (
  <View {...rest} className={`rounded-lg border border-border bg-surface1/80 p-s5 ${className}`} />
);

export function Button({ label, kind = "primary", busy, ...rest }: PressableProps & { label: string; kind?: "primary" | "outline" | "text" | "danger"; busy?: boolean }) {
  const box = { primary: "bg-primary", outline: "border border-borderStrong", text: "", danger: "bg-danger/15" }[kind];
  const text = { primary: "text-primaryOn", outline: "text-text", text: "text-primary", danger: "text-danger" }[kind];
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ busy, disabled: Boolean(rest.disabled) }} {...rest} className={`min-h-[48px] items-center justify-center rounded-md px-s4 active:opacity-80 disabled:opacity-60 ${box}`}>
      <T font="semibold" className={text}>{label}</T>
    </Pressable>
  );
}

export function Field({ label, error, bare, ...rest }: TextInputProps & { label: string; /** Without the words above it; a screen reader still says them. */ bare?: boolean; error?: string | null }) {
  const color = useColor();
  const [shown, setShown] = useState(false); // a password someone wants to check
  const secret = rest.secureTextEntry;
  return (
    <View className="gap-s1">
      {!bare && <View className="flex-row items-center justify-between"><T font="medium" className="text-small text-text2">{label}</T>{secret && <Pressable accessibilityRole="button" accessibilityLabel={`${shown ? "Hide" : "Show"} ${label.toLowerCase()}`} hitSlop={14} onPress={() => setShown(!shown)}><T font="semibold" className="text-small text-primary">{shown ? "Hide" : "Show"}</T></Pressable>}</View>}
      <TextInput accessibilityLabel={label} placeholderTextColor={color("muted")} {...rest} secureTextEntry={secret && !shown} className={`min-h-[52px] rounded-md border bg-bg/60 px-s4 text-body text-text ${error ? "border-danger" : "border-borderStrong"}`} style={{ fontFamily: FONT.regular }} />
      {error ? <T accessibilityRole="alert" className="text-small text-danger">{error}</T> : null}
    </View>
  );
}

/** One choice out of a few. `line`: tabs that stay on one line and slide sideways when they don't fit. */
export function Choice<V extends string>({ options, value, onChange, line }: { line?: boolean; options: { value: V; label: string; dot?: string }[]; value: V; onChange: (v: V) => void }) {
  const strip = useRef<ScrollView>(null), places = useRef(new Map<V, number>());
  const show = (v: V) => { const x = places.current.get(v); if (x !== undefined) strip.current?.scrollTo({ x: Math.max(0, x - 80), animated: true }); };
  useEffect(() => show(value), [value]);
  const chips = (
    <View accessibilityRole="radiogroup" className={`flex-row gap-s2 ${line ? "" : "flex-wrap"}`}>
      {options.map((o) => (
        <Pressable key={o.value} onLayout={line ? (e) => { places.current.set(o.value, e.nativeEvent.layout.x); if (o.value === value) show(value); } : undefined} accessibilityRole="radio" accessibilityState={{ checked: o.value === value }} onPress={() => onChange(o.value)} className={`min-h-[44px] flex-row items-center gap-s2 rounded-full border px-s4 ${o.value === value ? "border-primary bg-primary/15" : "border-borderStrong"}`}>
          {o.dot ? <View className="h-3 w-3 rounded-full" style={{ backgroundColor: o.dot }} /> : null}
          <T font="semibold" className={`text-small ${o.value === value ? "text-text" : "text-text2"}`}>{o.label}</T>
        </Pressable>
      ))}
    </View>
  );
  return line ? <ScrollView ref={strip} horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" className="-mx-s4 flex-grow-0" contentContainerClassName="px-s4">{chips}</ScrollView> : chips;
}

/** Loading, failed (with retry) or the content. */
export function Loaded<D>({ query, what, children }: { query: { data?: D; error: Error | null; refetch: () => unknown }; what: string; children: (data: D) => ReactNode }) {
  if (query.data !== undefined) return <>{children(query.data)}</>;
  if (!query.error) return <ActivityIndicator accessibilityLabel={`Loading ${what}`} className="py-s5" />;
  return (
    <View className="gap-s3">
      <T accessibilityRole="alert">{`Couldn't load ${what}. ${errorText(query.error, "Check your connection.")}`}</T>
      <Button kind="outline" label="Try again" onPress={() => void query.refetch()} />
    </View>
  );
}

const PATHS = {
  home: "M3 11 12 4l9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1Z",
  money: "M3 7h18v12H3zM3 11h18M16 15h2",
  tasks: "M9 6h11M9 12h11M9 18h11M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2",
  settings: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2Z",
  plus: "M12 5v14M5 12h14",
  back: "M15 6l-6 6 6 6",
  next: "M9 6l6 6-6 6",
  close: "M6 6l12 12M18 6 6 18",
  ai: "M12 2.500c.6 5.200 4.300 8.900 9.500 9.500-5.200.6-8.900 4.300-9.500 9.500-.6-5.200-4.300-8.900-9.500-9.500 5.200-.6 8.900-4.300 9.500-9.500Z",
  scan: "M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M8 9h8M8 12h8M8 15h5",
  filter: "M4 6h16M7 12h10M10 18h4",
  search: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14ZM20 20l-4-4",
  in: "M17 7 7 17M7 9v8h8",
  out: "M7 17 17 7M9 7h8v8",
  note: "M6 3h9l4 4v14H6zM9 12h7M9 16h5",
  message: "M4 5h16v11H9l-5 4z",
  eye: "M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12ZM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z",
  eyeOff: "M3 3l18 18M10 5.2A10 10 0 0 1 12 5c6 0 10 7 10 7a18 18 0 0 1-3 3.7M6.500 6.600C3.700 8.400 2 12 2 12s4 7 10 7a10 10 0 0 0 5.300-1.500M9.900 9.900a3 3 0 0 0 4.200 4.200",
};
export type IconName = keyof typeof PATHS;
export const Icon = ({ name, color, size = 22 }: { name: keyof typeof PATHS; color: string; size?: number }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round">
    <Path d={PATHS[name]} />
  </Svg>
);

export function IconButton({ icon, label, ...rest }: PressableProps & { icon: keyof typeof PATHS; label: string }) {
  const color = useColor();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: Boolean(rest.disabled) }} {...rest} className="h-[44px] w-[44px] items-center justify-center rounded-full active:bg-primary/15 disabled:opacity-40">
      <Icon name={icon} color={color("text")} />
    </Pressable>
  );
}
