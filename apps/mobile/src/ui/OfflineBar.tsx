import { clock, formatMoney, shortDate, toLocalDate, type CurrencyCode } from "@financetask/core";
import { useState } from "react";
import { Modal, ScrollView, View } from "react-native";
import { takeBack, tryAgain, useOffline } from "../lib/offline";
import { nameOf } from "../lib/waiting";
import { Button, IconButton, T } from "./kit";

const KIND = { transaction: "", task: "Task", note: "Note" };

/** Says when there is no connection, how old the numbers are, and what still has to be sent. */
export function OfflineBar({ zone, currency }: { zone: string; currency: CurrencyCode }) {
  const { offline, waiting, sending, loadedAt } = useOffline();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const refused = waiting.filter((w) => w.error).length, n = waiting.length;
  if (!offline && n === 0) return open ? <Sheet onClose={() => setOpen(false)}><T>Everything is sent.</T></Sheet> : null;
  const day = loadedAt && toLocalDate(new Date(loadedAt), zone);
  const time = loadedAt && day ? `${clock(new Date(loadedAt).toISOString(), zone)}${day === toLocalDate(new Date(), zone) ? "" : ` on ${shortDate(day)}`}` : null;
  const text = [
    offline && `You're offline.${time ? ` This is what loaded at ${time}.` : ""}`,
    n > 0 && (!offline && refused > 0 ? `${refused} couldn't be sent.` : sending && !offline ? `Sending ${n}…` : `${n} waiting to be sent.`),
  ].filter(Boolean).join(" ");
  const again = async () => { setBusy(true); await tryAgain().finally(() => setBusy(false)); };
  return (
    <View accessibilityLiveRegion="polite" className="flex-row items-center gap-s2 border-b border-border bg-warning/15 pl-s4">
      <T className="min-w-0 flex-1 py-s2 text-small text-text">{text}</T>
      {n > 0 ? <Button kind="text" label="See" onPress={() => setOpen(true)} /> : <Button kind="text" label={busy ? "Trying…" : "Try again"} disabled={busy} onPress={() => void again()} />}
      {open && (
        <Sheet onClose={() => setOpen(false)}>
          <T className="text-small text-text2">These are on this phone only. They are sent by themselves once you're connected and the app is open.</T>
          {waiting.map((w) => (
            <View key={w.id} className="gap-s1 border-t border-border py-s2">
              <View className="flex-row items-center gap-s2">
                <View className="min-w-0 flex-1">
                  <T font="medium" numberOfLines={1} className="text-small">{nameOf(w)}</T>
                  <T className="text-caption text-text2">{w.kind === "transaction" ? `${w.input.type === "income" ? "+" : "−"}${formatMoney(w.input.amount, currency)}` : KIND[w.kind]}</T>
                </View>
                <Button kind="text" label="Remove" accessibilityLabel={`Remove ${nameOf(w)}`} disabled={sending} onPress={() => takeBack(w.id)} />
              </View>
              {w.error && <T accessibilityRole="alert" className="text-caption text-danger">{`Not accepted: ${w.error} Open it to change it, or remove it.`}</T>}
            </View>
          ))}
          <Button label={busy || sending ? "Trying…" : "Send now"} busy={busy || sending} disabled={busy || sending} onPress={() => void again()} />
        </Sheet>
      )}
    </View>
  );
}

const Sheet = ({ onClose, children }: { onClose: () => void; children: React.ReactNode }) => (
  <Modal transparent animationType="slide" onRequestClose={onClose}>
    <View className="flex-1 justify-end bg-black/50">
      <View accessibilityViewIsModal className="max-h-[80%] rounded-t-lg border border-border bg-surface1">
        <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 36, gap: 12 }}>
          <View className="flex-row items-center justify-between"><T font="semibold" accessibilityRole="header">Waiting to be sent</T><IconButton icon="close" label="Close" onPress={onClose} /></View>
          {children}
        </ScrollView>
      </View>
    </View>
  </Modal>
);
