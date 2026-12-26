import { pocketText, signedAmount, useCategories, useFirstLogged, useProfile, useYear, yearOf, type BudgetData } from "@financetask/api";
import { bestAndHardest, formatMoneyShort, fromMinor, monthName, toCsv } from "@financetask/core";
import { useState } from "react";
import { View } from "react-native";
import { reportHtml, shareCsv, sharePdf } from "../lib/share";
import { Card, IconButton, Loaded, T } from "./kit";
import { ShareButtons } from "./ShareButtons";
import { useCategoryColor } from "./theme";

/** A whole year: what came in, what went out, month by month and by category. Bills count as spending here. */
export function YearPart({ b }: { b: BudgetData }) {
  const thisYear = b.today.slice(0, 4);
  const [year, setYear] = useState(thisYear);
  const list = useYear(year), categories = useCategories();
  const from = useFirstLogged().data?.slice(0, 4) ?? thisYear;
  const name = useProfile().data?.fullName?.trim() || null;
  const color = useCategoryColor();
  const query = { data: list.data && categories.data ? yearOf(year, b.plan, categories.data, list.data, b.today) : undefined, error: list.error ?? categories.error, refetch: () => Promise.all([list.refetch(), categories.refetch()]) };
  const money = (v: number) => formatMoneyShort(v, b.currency);
  return (
    <View className="gap-s3">
      <View className="flex-row items-center justify-between rounded-full border border-border bg-surface1/80">
        <IconButton icon="back" label="Previous year" disabled={year <= from} onPress={() => setYear(String(Number(year) - 1))} />
        <T font="semibold" accessibilityLiveRegion="polite">{year}</T>
        <IconButton icon="next" label="Next year" disabled={year >= thisYear} onPress={() => setYear(String(Number(year) + 1))} />
      </View>
      <Loaded query={query} what="this report">
        {(y) => {
          const months = y.months.filter((m) => !m.empty), picks = bestAndHardest(y.months);
          if (months.length === 0) return <T className="py-s5 text-center text-text2">{`Nothing was logged in ${year}.`}</T>;
          const totals: [string, string][] = [["Income", money(y.income)], ["Spent, bills included", money(y.spent)], ["Saved", signedAmount(y.saved, money)], ["Under budget", y.full ? `${y.under} of ${y.full} months` : "No full month yet"]];
          const top = y.categories[0]?.amount ?? 1;
          return (
            <>
              <View className="flex-row flex-wrap gap-s3">
                {totals.map(([k, v]) => <View key={k} accessible className="min-w-[140px] flex-1 rounded-lg border border-border bg-surface1/80 p-s4"><T className="text-small text-text2">{k}</T><T font="number" className="text-h3 text-text">{v}</T></View>)}
              </View>
              {picks && <T className="text-small text-text2">{`Best month: ${monthName(picks.best.month)}, ${pocketText(picks.best, money)}. Hardest: ${monthName(picks.hardest.month)}, ${pocketText(picks.hardest, money)}.`}</T>}
              <Card className="py-s3">
                <T font="semibold" accessibilityRole="header" className="pb-s2">Month by month</T>
                {months.map((m) => (
                  <View key={m.month} accessible className="gap-s1 border-t border-border py-s2">
                    <View className="flex-row justify-between"><T font="medium" className="text-small">{`${monthName(m.month)}${m.closed ? "" : " so far"}`}</T><T font="number" className={`text-small ${m.saved < 0 ? "text-danger" : "text-success"}`}>{`${signedAmount(m.saved, money)} saved`}</T></View>
                    <T className="text-caption text-text2">{`In ${money(m.income)} · out ${money(m.spent)} · pocket money ${pocketText(m, money)}`}</T>
                  </View>
                ))}
              </Card>
              <Card className="gap-s3">
                <T font="semibold" accessibilityRole="header">Where it went</T>
                {y.categories.slice(0, 10).map((c) => (
                  <View key={c.id ?? "none"} accessible className="gap-s1">
                    <View className="flex-row justify-between gap-s2"><T numberOfLines={1} className="min-w-0 flex-1 text-small">{c.name}</T><T font="number" className="text-small">{`${money(c.amount)} · ${Math.round((c.amount / Math.max(1, y.spent)) * 100)}%`}</T></View>
                    <View className="h-1.5 overflow-hidden rounded-full bg-border"><View className="h-1.5 rounded-full" style={{ width: `${(c.amount / top) * 100}%`, backgroundColor: color(c.color) }} /></View>
                  </View>
                ))}
                {y.categories.length > 10 && <T className="text-caption text-text2">{`And ${y.categories.length - 10} smaller ones.`}</T>}
              </Card>
              <ShareButtons
                pdf={() => sharePdf(`financetask-${year}`, reportHtml(`${year}${year === thisYear ? " so far" : ""}`, name, totals, [
                  { title: "Month by month", head: ["Month", "Income", "Spent", "Saved", "Pocket money"], rows: months.map((m) => [monthName(m.month), money(m.income), money(m.spent), signedAmount(m.saved, money), pocketText(m, money)]) },
                  { title: "Where it went", head: ["Category", "Spent"], rows: y.categories.map((c) => [c.name, money(c.amount)]) },
                ]))}
                csv={() => shareCsv(`financetask-${year}`, toCsv(months.map((m) => ({ month: m.month, currency: b.currency, income: fromMinor(m.income), spent: fromMinor(m.spent), saved: fromMinor(m.saved), pocket_left: m.left === null ? "" : fromMinor(m.left) }))))}
              />
            </>
          );
        }}
      </Loaded>
    </View>
  );
}
