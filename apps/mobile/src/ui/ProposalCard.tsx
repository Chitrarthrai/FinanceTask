import type { BudgetData, Card as Proposed } from "@financetask/api";
import { clock, dueText, effectOn, formatMoney, nearDate } from "@financetask/core";
import { View } from "react-native";
import { Button, Card, T } from "./kit";

/** Something the AI suggests. Only Confirm saves it. */
export function ProposalCard({ card, b, onConfirm, onUndo, onEdit }: { card: Proposed; b: BudgetData; onConfirm: () => void; onUndo: () => void; onEdit?: () => void }) {
  const { ready, at } = card, busy = at === "busy", open = at === "open" || busy;
  const money = ready.kind === "money" ? ready : null, what = money ? money.input.type : "task";
  const effect = open ? effectOn(ready, b) : null;
  return (
    <Card className="gap-s2 border-primary p-s4">
      <T font="semibold" className="text-caption text-primary">{at === "saved" ? "Added" : at === "undone" ? "Not saved" : `Add ${what}? Not saved yet`}</T>
      <View className="flex-row items-baseline justify-between gap-s3">
        <T font="semibold" className="min-w-0 flex-1">{ready.input.title}</T>
        {money && <T font="display" className="text-h3 text-text">{`${what === "income" ? "+" : ""}${formatMoney(money.input.amount, b.currency)}`}</T>}
      </View>
      <T className="text-small text-text2">{money ? [money.category?.name ?? "No category", nearDate(money.date, b.today), clock(money.input.occurredAt, b.timezone)].join(" · ") : ready.kind === "task" && ready.input.dueAt ? `Due ${dueText(ready.input.dueAt, b.timezone, b.today)} · with a reminder` : "No date"}</T>
      {effect && <T className="text-small text-text2">{effect}</T>}
      {card.note && <T className="text-small text-text2">{card.note}</T>}
      {card.problem && <T accessibilityRole="alert" className="text-small text-danger">{card.problem}</T>}
      {open && <Button label={busy ? "Saving…" : "Confirm"} busy={busy} disabled={busy} onPress={onConfirm} />}
      {open && onEdit && <Button kind="outline" label="Edit" disabled={busy} onPress={onEdit} />}
      {at === "saved" && <Button kind="text" label="Undo" onPress={onUndo} />}
    </Card>
  );
}
