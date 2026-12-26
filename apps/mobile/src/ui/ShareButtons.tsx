import { errorText } from "@financetask/core";
import { useState } from "react";
import { View } from "react-native";
import { Button, T } from "./kit";

/** PDF and CSV of what is on the page. */
export function ShareButtons({ pdf, csv }: { pdf?: () => Promise<void>; csv: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (what: () => Promise<void>) => {
    setBusy(true); setError(null);
    try { await what(); } catch (e) { setError(`Couldn't make the file. ${errorText(e, "Try again.")}`); }
    setBusy(false);
  };
  return (
    <View className="gap-s2">
      <View className="flex-row gap-s2">
        {pdf && <Button kind="outline" label="Share PDF" disabled={busy} onPress={() => void run(pdf)} />}
        <Button kind="outline" label="Share CSV" disabled={busy} onPress={() => void run(csv)} />
      </View>
      {error && <T accessibilityRole="alert" className="text-small text-danger">{error}</T>}
    </View>
  );
}
