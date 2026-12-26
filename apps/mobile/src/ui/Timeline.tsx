import { formatMoneyShort, monthName, shortDate, type CurrencyCode, type LocalDate, type TimelineDay } from "@financetask/core";
import { useState } from "react";
import { Pressable, View, type GestureResponderEvent } from "react-native";
import Svg, { Circle, G, Line, Polyline, Rect } from "react-native-svg";
import { hideAmounts, usePrivacy } from "../lib/prefs";
import { Card, T } from "./kit";
import { useColor } from "./theme";

const H = 110;

/** The month as bars with the allowance line. Drag, or use the screen reader's adjust gesture, to look back. */
export function Timeline({ days, today, selected, onSelect, currency }: {
  days: TimelineDay[];
  today: LocalDate;
  selected: LocalDate;
  onSelect: (day: LocalDate) => void;
  currency: CurrencyCode;
}) {
  const color = useColor();
  const [width, setWidth] = useState(0);
  const step = width / days.length;
  const top = Math.max(1, ...days.map((d) => Math.max(d.spent ?? 0, d.allowance)));
  const y = (v: number) => H - (v / top) * (H - 14);
  const mid = (i: number) => (i + 0.5) * step;
  const last = days.findIndex((d) => d.date === today);
  const at = days.findIndex((d) => d.date === selected);
  const day = days[at];
  const hidden = usePrivacy();
  const money = (v: number) => { const text = formatMoneyShort(v, currency); return hidden ? hideAmounts(text) : text; };
  const pick = (i: number) => onSelect(days[Math.min(last, Math.max(0, i))].date);
  const onTouch = (e: GestureResponderEvent) => width > 0 && pick(Math.floor(e.nativeEvent.locationX / step));

  return (
    <Card className="gap-s3">
      <View className="min-h-[32px] flex-row items-center justify-between">
        <T font="semibold" accessibilityRole="header">{`${monthName(today.slice(0, 7))} timeline`}</T>
        {selected === today ? <T className="text-caption text-text2">Drag to look back</T> : (
          <Pressable accessibilityRole="button" hitSlop={12} onPress={() => onSelect(today)}><T font="semibold" className="text-small text-primary">Back to today</T></Pressable>
        )}
      </View>
      <View
        testID="timeline"
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel="Day"
        accessibilityValue={{ text: `${shortDate(day.date)}: spent ${money(day.spent ?? 0)}, allowance ${money(day.allowance)}` }}
        accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
        onAccessibilityAction={(e) => pick(at + (e.nativeEvent.actionName === "increment" ? 1 : -1))}
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderGrant={onTouch}
        onResponderMove={onTouch}
        style={{ height: H }}
      >
        <View pointerEvents="none">
          {width > 0 && (
            <Svg width={width} height={H}>
              {days.map((d, i) => {
                const h = d.spent === null ? 5 : Math.max(4, H - y(d.spent));
                const over = d.spent !== null && d.spent > d.allowance;
                const fill = i === at ? color("primary") : d.spent === null ? color("border") : over ? color("warning") : color("primary", 0.5);
                return (
                  <G key={d.date}>
                    {d.date < today && !over && <Circle cx={mid(i)} cy={H - h} r={4.5} fill={color("success", 0.4)} />}
                    <Rect x={i * step + step * 0.18} y={H - h} width={step * 0.64} height={h} rx={2} fill={fill} />
                  </G>
                );
              })}
              <Polyline points={days.map((d, i) => `${mid(i)},${y(d.allowance)}`).join(" ")} fill="none" stroke={color("text2")} strokeWidth={1.4} strokeDasharray={[4, 4]} />
              <Line x1={mid(at)} x2={mid(at)} y1={0} y2={H} stroke={color("primary")} strokeWidth={2} />
              <Circle cx={mid(at)} cy={6} r={6} fill={color("primary")} />
            </Svg>
          )}
        </View>
      </View>
      <View importantForAccessibility="no-hide-descendants" style={{ height: 14 }}>
        {width > 0 && days.map((d, i) => (i % 5 === 0 && days.length - 1 - i > 2) || i === days.length - 1 ? <T key={d.date} className="text-center text-[10px] text-muted" style={{ position: "absolute", width: 24, left: Math.min(width - 24, Math.max(0, mid(i) - 12)) }}>{String(i + 1)}</T> : null)}
      </View>
      <View className="flex-row flex-wrap gap-x-s3 gap-y-s1">
        {([["bg-success/40", "closed under budget"], ["bg-text2", "allowance"], ["bg-warning", "over that day"]] as const).map(([dot, text]) => (
          <View key={text} className="flex-row items-center gap-s1"><View className={text === "allowance" ? `h-[2px] w-3 ${dot}` : `h-2 w-2 rounded-full ${dot}`} /><T className="text-[11px] text-muted">{text}</T></View>
        ))}
      </View>
      <T className="text-caption text-text2">{`${shortDate(day.date)} · spent ${money(day.spent ?? 0)} · allowance ${money(day.allowance)}`}</T>
    </Card>
  );
}
