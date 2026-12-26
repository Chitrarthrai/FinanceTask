import type { Category, Transaction } from "@financetask/api";
import { clock, paymentLabel, signedMoney, type CurrencyCode } from "@financetask/core";
import { Pressable, View } from "react-native";
import { useOffline } from "../lib/offline";
import { hideAmounts, usePrivacy } from "../lib/prefs";
import { Bead } from "./Bead";
import { T } from "./kit";
import { useCategoryColor } from "./theme";

export function TransactionRow({ t, category, currency, timeZone, when, onPress }: { t: Transaction; category?: Category; currency: CurrencyCode; timeZone: string; when?: string; onPress?: () => void }) {
  const color = useCategoryColor();
  const hidden = usePrivacy(), signed = signedMoney(t, currency), amount = hidden ? hideAmounts(signed) : signed;
  const unsent = useOffline().waiting.some((w) => w.id === t.id);
  const saving = t.id.startsWith("temp-");
  const meta = [category?.name ?? "No category", paymentLabel(t.paymentMethod), when ?? clock(t.occurredAt, timeZone), t.reviewStatus === "pending" && "To review", t.recurringRuleId && "Repeats", t.receiptPath && "Receipt", saving && "Saving…", unsent && "Not sent yet"].filter(Boolean).join(" · ");
  return (
    <Pressable accessible accessibilityRole={onPress ? "button" : "text"} accessibilityLabel={`${t.title}, ${amount}, ${meta}`} disabled={!onPress || saving} onPress={onPress} className="min-h-[56px] flex-row items-center gap-s3 border-t border-border py-s2 active:opacity-70">
      <Bead color={color(category?.color ?? null)} />
      <View className="min-w-0 flex-1">
        <T font="medium" className="text-small text-text" numberOfLines={1}>{t.title}</T>
        <T className="text-caption text-muted" numberOfLines={1}>{meta}</T>
      </View>
      <T font="number" className={t.type === "income" ? "text-success" : "text-text"}>{amount}</T>
    </Pressable>
  );
}
