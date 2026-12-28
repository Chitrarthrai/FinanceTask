import { pocketSpendByCategory, reportLines, topShop, useBudget, useCategories, useProfile, useTransactions, type BudgetData } from "@financetask/api";
import { compareSpending, daysUnderBudget, formatMoneyShort, fromMinor, insights, monthName, monthRange, monthTitle, settingsOn, shiftMonth, toCsv } from "@financetask/core";
import { View } from "react-native";
import { reportHtml, shareCsv, sharePdf } from "../lib/share";
import { Card, Loaded, T } from "./kit";
import { ShareButtons } from "./ShareButtons";
import { useCategoryColor } from "./theme";

const TONE = { warn: "text-warning", good: "text-success", plain: "text-text" };

/** A month in numbers: totals, against the month before, what stands out, and the plan next to what was logged. */
export function InsightsPart({ b: now, month }: { b: BudgetData; month: string }) {
  const past = month < now.today.slice(0, 7), prev = shiftMonth(month, -1);
  const closed = useBudget(past ? monthRange(month).end : undefined);
  const list = useTransactions(month), last = useTransactions(prev), categories = useCategories();
  const color = useCategoryColor();
  const person = useProfile().data?.fullName?.trim() || null;
  const b = past ? closed.data : now;
  const query = {
    data: b && list.data && categories.data ? { b, list: list.data, cats: categories.data } : undefined,
    error: (past ? closed.error : null) ?? list.error ?? categories.error,
    refetch: () => Promise.all([closed.refetch(), list.refetch(), categories.refetch()]),
  };
  return (
    <Loaded query={query} what="your analytics">
      {({ b, list, cats }) => {
        const money = (v: number) => formatMoneyShort(v, b.currency), name = monthName(month), prevName = monthName(prev), day = b.today, n = Number(day.slice(8));
        const rows = pocketSpendByCategory(list.filter((t) => t.localDate <= day), cats, day);
        // An unfinished month is compared with the same days of the one before.
        const before = last.data ? pocketSpendByCategory(past ? last.data : last.data.filter((t) => t.localDate.slice(8) <= day.slice(8)), cats, day) : [];
        const compared = Boolean(last.data?.some((t) => t.type === "expense" && t.reviewStatus === "approved"));
        const spent = b.spentBeforeToday + b.spentToday, days = b.timeline.filter((d) => !d.noBudget && (past || d.date < day)), budgeted = b.health !== "unconfigured";
        const few = b.timeline.filter((d) => (d.spent ?? 0) > 0).length < 3;
        const changes = compareSpending(rows, before);
        const found = few || (!last.data && !last.isError) ? [] : insights({ month, open: !past, days: b.timeline, changes, compared, topShop: (id) => topShop(list, id), currency: b.currency });
        const tiles: [string, string, string][] = [
          [`Spent in ${name}`, money(spent), "Pocket money"],
          ["Average per day", money(Math.round(spent / n)), `Over ${n} ${n === 1 ? "day" : "days"}`],
          ["Days under budget", budgeted ? `${daysUnderBudget(days)} of ${days.length}` : "None", budgeted ? "Within that day's allowance" : "No budget"],
          b.poolRemaining < 0 ? ["Over budget", money(-b.poolRemaining), "More than the pocket money"] : [past ? "Left over" : "Left this month", budgeted ? money(b.poolRemaining) : "None", budgeted ? `Savings planned ${money(b.savings)}` : "No budget"],
        ];
        return (
          <View className="gap-s3">
            <View className="flex-row flex-wrap gap-s3">
              {tiles.map(([k, v, note]) => (
                <View key={k} accessible className="min-w-[140px] flex-1 rounded-lg border border-border bg-surface1/80 p-s4">
                  <T className="text-small text-text2">{k}</T><T font="number" className="text-h3 text-text">{v}</T><T className="text-caption text-text2">{note}</T>
                </View>
              ))}
            </View>
            {few && <T className="text-small text-text2">{`Not enough days with spending in ${name} to spot patterns yet.`}</T>}
            {found.map((i) => <Card key={i.title} className="gap-s1 py-s3"><T font="semibold" className={`text-small ${TONE[i.tone]}`}>{i.title}</T><T className="text-caption text-text2">{i.detail}</T></Card>)}
            <Card className="gap-s3">
              <T font="semibold" accessibilityRole="header">{compared ? `Against ${prevName}` : "By category"}</T>
              {compared && <T className="text-caption text-text2">{past ? "Whole months" : `The same ${n} ${n === 1 ? "day" : "days"} of both months`}</T>}
              {last.isError && !last.data && <T className="text-caption text-warning">{`Couldn't load ${prevName} to compare with.`}</T>}
              {changes.length === 0 && <T className="text-small text-text2">{`No pocket money spent in ${name}${past ? "" : " yet"}.`}</T>}
              {changes.slice(0, 10).map((c) => (
                <View key={c.id ?? "none"} accessible accessibilityLabel={`${c.name}, ${money(c.amount)}${compared ? `, ${money(c.before)} in ${prevName}` : ""}`} className="gap-s1">
                  <View className="flex-row items-center justify-between gap-s2">
                    <T numberOfLines={1} className="min-w-0 flex-1 text-small text-text">{c.name}</T>
                    <T font="number" className="text-small text-text">{money(c.amount)}</T>
                    {compared && <T font="number" className={`w-[56px] text-right text-caption ${!c.percent ? "text-text2" : c.percent > 0 ? "text-warning" : "text-success"}`}>{c.percent === null ? "New" : `${c.percent > 0 ? "+" : c.percent < 0 ? "−" : ""}${Math.abs(c.percent)}%`}</T>}
                  </View>
                  <View className="h-1.5 overflow-hidden rounded-full bg-border"><View className="h-1.5 rounded-full" style={{ width: `${(c.amount / Math.max(1, ...changes.map((x) => x.amount))) * 100}%`, backgroundColor: color(c.color) }} /></View>
                </View>
              ))}
              {changes.length > 10 && <T className="text-caption text-text2">{`And ${changes.length - 10} smaller ones.`}</T>}
            </Card>
            <Card>
              <T font="semibold" accessibilityRole="header" className="pb-s2 text-text">{`${name} report`}</T>
              {reportLines(b, cats, list, past).map((l) => (
                <View key={l.name} accessible className="gap-s1 border-t border-border py-s2">
                  <View className="flex-row justify-between gap-s2"><T font="medium" className="text-small text-text">{l.name}</T><T font="number" className="text-small text-text">{l.actual === null ? "—" : money(l.actual)}</T></View>
                  <View className="flex-row justify-between gap-s2"><T className="text-caption text-text2">{l.planned === null ? "Not planned" : `Planned ${money(l.planned)}`}</T><T className={`text-caption ${l.tone === "bad" ? "text-danger" : l.tone === "good" ? "text-success" : "text-text2"}`}>{l.diff}</T></View>
                </View>
              ))}
              {budgeted && settingsOn(b.plan, day).fixed.length === 0 && <T className="pt-s2 text-caption text-text2">No fixed costs in this budget.</T>}
            </Card>
            <ShareButtons
              pdf={() => sharePdf(`financetask-report-${month}`, reportHtml(`${monthTitle(month)}${past ? "" : " so far"}`, person, tiles.map(([k, v]) => [k, v]), [
                { title: "Plan and what was logged", head: ["", "Planned", "Logged", "Difference"], rows: reportLines(b, cats, list, past).map((l) => [l.name, l.planned === null ? "—" : money(l.planned), l.actual === null ? "—" : money(l.actual), l.diff]) },
                { title: "Pocket money by category", head: ["Category", "Spent"], rows: rows.map((r) => [r.name, money(r.amount)]) },
              ]))}
              csv={() => shareCsv(`financetask-report-${month}`, toCsv(reportLines(b, cats, list, past).map((l) => ({ line: l.name, currency: b.currency, planned: l.planned === null ? "" : fromMinor(l.planned), logged: l.actual === null ? "" : fromMinor(l.actual) }))))}
            />
          </View>
        );
      }}
    </Loaded>
  );
}
