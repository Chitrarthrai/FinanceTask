import { errorText } from "@financetask/core";
import { useCallback, useEffect, useState } from "react";
import { View } from "react-native";
import { Button, T } from "./kit";

type Undo = { text: string; run: () => Promise<unknown>; busy?: boolean; failed?: string };

/** One Undo at a time, for ten seconds. If undoing fails it stays, with the reason. */
export function useUndoBar() {
  const [now, setNow] = useState<Undo | null>(null);
  useEffect(() => {
    if (!now || now.busy || now.failed) return;
    const timer = setTimeout(() => setNow(null), 10_000);
    return () => clearTimeout(timer);
  }, [now]);
  const offer = useCallback((text: string, run: () => Promise<unknown>) => setNow({ text, run }), []);
  const undo = async (u: Undo) => {
    const mine = { ...u, busy: true, failed: undefined };
    setNow(mine);
    try { await u.run(); setNow((n) => (n === mine ? null : n)); } catch (e) { setNow((n) => (n === mine ? { ...u, busy: false, failed: `Couldn't undo it. ${errorText(e, "Try again.")}` } : n)); }
  };
  return { now, offer, undo };
}

export function UndoBar({ undo: { now, undo } }: { undo: ReturnType<typeof useUndoBar> }) {
  if (!now) return null;
  return (
    <View accessibilityLiveRegion="polite" className="absolute inset-x-4 bottom-[104px] flex-row items-center justify-between gap-s2 rounded-lg border border-border bg-surface2 pl-s4">
      <T numberOfLines={2} className="flex-1 text-small text-text">{now.failed ?? now.text}</T>
      <Button kind="text" label={now.failed ? "Try again" : "Undo"} disabled={now.busy} onPress={() => void undo(now)} />
    </View>
  );
}
