import { settingsOn, errorText, formatMoneyShort } from "@financetask/core";
import { signOut, useApiClient, useProfile, useSaveProfile, type BudgetData } from "@financetask/api";
import { useState } from "react";
import { ScrollView, View } from "react-native";
import { forgetLock, setLock, useLockOn } from "../lib/lock";
import { useOffline } from "../lib/offline";
import { Button, Card, Field, Loaded, T } from "../ui/kit";

/** Your name, the budget to read, and signing out. The budget itself is changed on the website for now. */
export function SettingsScreen({ b }: { b?: BudgetData }) {
  const client = useApiClient();
  const profile = useProfile();
  const save = useSaveProfile();
  const [name, setName] = useState<string | null>(null);
  const lock = useLockOn();
  const unsent = useOffline().waiting.length;
  const [locking, setLocking] = useState(false);
  const [lockError, setLockError] = useState<string | null>(null);
  const switchLock = async () => {
    setLocking(true); setLockError(null);
    try { setLockError(await setLock(!lock)); } catch (e) { setLockError(errorText(e, "Nothing changed. Try again.")); }
    setLocking(false);
  };
  const [error, setError] = useState<string | null>(null);
  const s = b && settingsOn(b.plan, b.today);
  const sum = (lines: { amount: number }[]) => lines.reduce((t, l) => t + l.amount, 0);
  const keep = async () => {
    try { await save.mutateAsync({ fullName: name }); setName(null); } catch { /* shown below; the typed name stays */ }
  };
  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingBottom: 120, gap: 16 }}>
      <T font="display" accessibilityRole="header" className="text-h2 text-text">Settings</T>
      <Card className="gap-s3">
        <T font="semibold" accessibilityRole="header">Profile</T>
        <Loaded query={profile} what="your profile">
          {(p) => name === null ? (
            <View className="flex-row items-center justify-between gap-s3">
              <View className="min-w-0 flex-1"><T font="medium" numberOfLines={1}>{p.fullName?.trim() || "No name yet"}</T><T numberOfLines={1} className="text-small text-text2">{p.email}</T></View>
              <Button kind="text" label="Edit name" onPress={() => { save.reset(); setName(p.fullName ?? ""); }} />
            </View>
          ) : (
            <View className="gap-s3">
              <Field label="Name" autoFocus maxLength={80} value={name} onChangeText={setName} error={save.error ? `Not saved. ${errorText(save.error, "Try again.")}` : null} />
              <View className="flex-row gap-s2"><Button label={save.isPending ? "Saving…" : "Save"} disabled={save.isPending} onPress={() => void keep()} /><Button kind="text" label="Cancel" disabled={save.isPending} onPress={() => setName(null)} /></View>
            </View>
          )}
        </Loaded>
      </Card>
      {b && s && (
        <Card className="gap-s2">
          <T font="semibold" accessibilityRole="header">Budget</T>
          {([["Monthly salary", s.monthlySalary], ["Fixed costs", sum(s.fixed)], ["Changing bills", sum(s.variable)], ["Savings", b.savings], ["Emergency fund", s.emergencyFund]] as const).map(([k, v]) => (
            <View key={k} accessible className="min-h-[40px] flex-row items-center justify-between border-t border-border"><T className="text-small text-text2">{k}</T><T font="number" className="text-small text-text">{formatMoneyShort(v, b.currency)}</T></View>
          ))}
          <T className="text-caption text-text2">To change it, open Settings on the website.</T>
        </Card>
      )}
      <Card className="gap-s3">
        <T font="semibold" accessibilityRole="header">App lock</T>
        <T className="text-small text-text2">{lock ? "On. It asks for your fingerprint, face or PIN when the app opens, and after more than a minute away." : "Off. Anyone holding this unlocked phone can open the app."}</T>
        {lockError && <T accessibilityRole="alert" className="text-small text-danger">{lockError}</T>}
        <Button kind="outline" label={lock ? "Turn off the lock" : "Turn on the lock"} disabled={lock === null || locking} onPress={() => void switchLock()} />
      </Card>
      {error && <T accessibilityRole="alert" className="text-danger">{error}</T>}
      {unsent > 0 && <T className="text-small text-warning">{`${unsent === 1 ? "1 entry hasn't" : `${unsent} entries haven't`} been sent yet. If you sign out, ${unsent === 1 ? "it stays" : "they stay"} on this phone and ${unsent === 1 ? "is" : "are"} sent when you sign in here again.`}</T>}
      <Button kind="outline" label="Sign out" onPress={() => { setError(null); signOut(client).then(forgetLock).catch((e: unknown) => setError(errorText(e, "Couldn't sign out"))); }} />
    </ScrollView>
  );
}
