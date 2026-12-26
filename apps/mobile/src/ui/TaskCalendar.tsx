import { useProfile, useTasksDue, type Task } from "@financetask/api";
import { addDays, calendarDays, dueParts, fromLocalDateTime, longDate, monthTitle, shiftMonth, type LocalDate } from "@financetask/core";
import { useState, type ReactNode } from "react";
import { Pressable, View } from "react-native";
import { Card, IconButton, Loaded, T } from "./kit";

/** A month of due dates. Tap a day to see what is due on it. */
export function TaskCalendar({ zone, today, row, onAdd }: { zone: string; today: LocalDate; row: (t: Task) => ReactNode; onAdd: (day: LocalDate) => void }) {
  const [day, setDay] = useState(today);
  const month = day.slice(0, 7), days = calendarDays(month, useProfile().data?.weekStart ?? 1);
  const query = useTasksDue({ from: fromLocalDateTime(days[0], "00:00", zone), to: fromLocalDateTime(addDays(days[days.length - 1], 1), "00:00", zone) });
  const on = (d: LocalDate) => query.data?.filter((t) => dueParts(t.dueAt, zone).date === d) ?? [];
  const move = (n: number) => { const next = shiftMonth(month, n); setDay(next === today.slice(0, 7) ? today : `${next}-01`); };
  return (
    <View className="gap-s3">
      <Card className="gap-s2 p-s3">
        <View className="flex-row items-center justify-between">
          <IconButton icon="back" label="Previous month" onPress={() => move(-1)} />
          <T font="semibold" accessibilityLiveRegion="polite">{monthTitle(month)}</T>
          <IconButton icon="next" label="Next month" onPress={() => move(1)} />
        </View>
        {Array.from({ length: days.length / 7 + 1 }, (_, w) => (
          <View key={w} className="flex-row">
            {days.slice(Math.max(0, w - 1) * 7, Math.max(0, w - 1) * 7 + 7).map((d) => {
              if (w === 0) return <T key={d} importantForAccessibility="no" className="flex-1 text-center text-caption text-muted">{new Date(`${d}T00:00:00Z`).toLocaleDateString("en", { weekday: "short", timeZone: "UTC" }).slice(0, 2)}</T>;
              const n = on(d).filter((t) => t.status === "todo" || t.status === "in_progress").length, inside = d.startsWith(month);
              return (
                <Pressable key={d} accessibilityRole="button" accessibilityState={{ selected: d === day }} accessibilityLabel={`${longDate(d)}${n ? `, ${n} to do` : ""}`} onPress={() => setDay(d)} className={`h-[44px] flex-1 items-center justify-center rounded-md ${d === day ? "bg-primary/25" : ""}`}>
                  <T font={d === today ? "semibold" : "regular"} className={`text-small ${d === today ? "text-primary" : inside ? "text-text" : "text-muted"}`}>{String(Number(d.slice(8)))}</T>
                  <View className={`h-1.5 w-1.5 rounded-full ${n ? "bg-warning" : ""}`} />
                </Pressable>
              );
            })}
          </View>
        ))}
      </Card>
      <Card className="py-s3">
        <View className="flex-row items-center justify-between"><T font="semibold" accessibilityRole="header" className="text-small">{longDate(day)}</T><IconButton icon="plus" label={`Add a task on ${longDate(day)}`} onPress={() => onAdd(day)} /></View>
        <Loaded query={query} what="this month's tasks">{() => { const list = on(day); return list.length === 0 ? <T className="text-small text-text2">Nothing due.</T> : <>{list.map(row)}</>; }}</Loaded>
      </Card>
    </View>
  );
}
