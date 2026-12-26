import { settingsOn, errorText, formatMoneyShort, type BudgetForm } from "@financetask/core";
import { signOut, useApiClient, useProfile, useSaveProfile, type BudgetData } from "@financetask/api";
import { useEffect, useState } from "react";
import { BackHandler, ScrollView, View } from "react-native";
import { setRemindersOn, useRemindersOn } from "../lib/prefs";
import { allowReminders } from "../lib/reminders";
import { forgetLock, setLock, useLockOn } from "../lib/lock";
import { useOffline } from "../lib/offline";
import { exportEverything } from "../lib/share";
import { PreferencesPart } from "../ui/PreferencesPart";
import { DeletePart, PasswordPart } from "../ui/AccountPart";
import { Avatar, PhotoButtons } from "../ui/Avatar";
import { BudgetEditor } from "../ui/BudgetEditor";
import { Button, Card, Field, IconButton, Loaded, T } from "../ui/kit";

const PAGES = { preferences: "Preferences", budget: "Budget", password: "Password", delete: "Delete account" };

/** Your profile, budget, app lock and account. Budget, password and deleting have a page of their own. */
export function SettingsScreen({ b, draft, setDraft }: { b?: BudgetData; draft: BudgetForm | null; setDraft: (f: BudgetForm | null) => void }) {
  const [page, setPage] = useState<keyof typeof PAGES | null>(null);
  useEffect(() => {
    if (!page) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => { setPage(null); return true; });
    return () => sub.remove();
  }, [page]);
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
  const reminding = useRemindersOn();
  const [remindError, setRemindError] = useState<string | null>(null);
  const switchReminders = async () => {
    if (reminding) return setRemindersOn(false);
    const wrong = await allowReminders();
    setRemindError(wrong);
    if (!wrong) setRemindersOn(true);
  };
  const [error, setError] = useState<string | null>(null);
  const [copying, setCopying] = useState<string | null>(null);
  const copyAll = async (zone: string) => {
    setCopying("Reading everything…");
    try { const n = await exportEverything(client, zone); setCopying(n === null ? null : n === 0 ? "There is nothing to export." : `${n} files saved. Receipt pictures aren't in them.`); } catch (e) { setCopying(`Couldn't export. ${errorText(e, "Try again.")}`); }
  };
  const s = b && settingsOn(b.plan, b.today);
  const sum = (lines: { amount: number }[]) => lines.reduce((t, l) => t + l.amount, 0);
  const keep = async () => {
    try { await save.mutateAsync({ fullName: name }); setName(null); } catch { /* shown below; the typed name stays */ }
  };
  if (page) return (
    <ScrollView key={page} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingBottom: 120, gap: 16 }}>
      <View className="flex-row items-center gap-s2"><IconButton icon="back" label="Back to Settings" onPress={() => setPage(null)} /><T font="display" accessibilityRole="header" className="text-h2 text-text">{PAGES[page]}</T></View>
      {page === "budget" ? b && <BudgetEditor b={b} draft={draft} setDraft={setDraft} />
        : <Loaded query={profile} what="your account">{(p) => (page === "preferences" ? <PreferencesPart p={p} /> : page === "password" ? <PasswordPart p={p} /> : <DeletePart p={p} onCancel={() => setPage(null)} />)}</Loaded>}
    </ScrollView>
  );
  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingBottom: 120, gap: 16 }}>
      <T font="display" accessibilityRole="header" className="text-h2 text-text">Settings</T>
      <Card className="gap-s3">
        <T font="semibold" accessibilityRole="header">Profile</T>
        <Loaded query={profile} what="your profile">
          {(p) => name === null ? (
            <View className="gap-s3">
            <View className="flex-row items-center justify-between gap-s3">
              <Avatar path={p.avatarPath} letter={(p.fullName?.trim() || p.email || "You")[0].toUpperCase()} />
              <View className="min-w-0 flex-1"><T font="medium" numberOfLines={1}>{p.fullName?.trim() || "No name yet"}</T><T numberOfLines={1} className="text-small text-text2">{p.email}</T></View>
              <Button kind="text" label="Edit name" onPress={() => { save.reset(); setName(p.fullName ?? ""); }} />
            </View>
            <PhotoButtons p={p} />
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
          {draft && <T className="text-small text-warning">You have edits that aren't saved yet.</T>}
          {b.health !== "unconfigured" && <Button kind="outline" label="Change budget" onPress={() => setPage("budget")} />}
        </Card>
      )}
      <Card className="gap-s3">
        <T font="semibold" accessibilityRole="header">App lock</T>
        <T className="text-small text-text2">{lock ? "On. It asks for your fingerprint, face or PIN when the app opens, and after more than a minute away. The app switcher shows an empty page, and screenshots are off. Widgets still show amounts unless you hide them with the eye on Home." : "Off. Anyone holding this unlocked phone can open the app."}</T>
        {lockError && <T accessibilityRole="alert" className="text-small text-danger">{lockError}</T>}
        <Button kind="outline" label={lock ? "Turn off the lock" : "Turn on the lock"} disabled={lock === null || locking} onPress={() => void switchLock()} />
      </Card>
      <Card className="gap-s3">
        <T font="semibold" accessibilityRole="header">Task reminders</T>
        <T className="text-small text-text2">{`${reminding ? "On. Tasks with a reminder notify you on this phone." : "Off. Turn them on to be notified about tasks that have a reminder."} Android can deliver one a few minutes late. A task added on the website is known here once the app has been opened.${profile.data?.quietHours ? ` Quiet hours: ${profile.data.quietHours.from} to ${profile.data.quietHours.until}; they are set on the website.` : ""}`}</T>
        {remindError && <T accessibilityRole="alert" className="text-small text-danger">{remindError}</T>}
        <Button kind="outline" label={reminding ? "Turn off reminders" : "Turn on reminders"} onPress={() => void switchReminders()} />
      </Card>
      <Card className="gap-s2">
        <T font="semibold" accessibilityRole="header">Your data</T>
        <T className="text-small text-text2">Everything you typed, as CSV files in a folder you choose.</T>
        {copying && <T accessibilityLiveRegion="polite" className="text-small">{copying}</T>}
        <Button kind="outline" label="Export everything" disabled={!profile.data} onPress={() => void copyAll(profile.data!.timezone)} />
      </Card>
      <Button kind="outline" label="Preferences" onPress={() => setPage("preferences")} />
      <Card className="gap-s2">
        <T font="semibold" accessibilityRole="header">Account</T>
        <Button kind="outline" label="Change password" onPress={() => setPage("password")} />
        <Button kind="text" label="Delete account" onPress={() => setPage("delete")} />
      </Card>
      {error && <T accessibilityRole="alert" className="text-danger">{error}</T>}
      {unsent > 0 && <T className="text-small text-warning">{`${unsent === 1 ? "1 entry hasn't" : `${unsent} entries haven't`} been sent yet. If you sign out, ${unsent === 1 ? "it stays" : "they stay"} on this phone and ${unsent === 1 ? "is" : "are"} sent when you sign in here again.`}</T>}
      <Button kind="outline" label="Sign out" onPress={() => { setError(null); signOut(client).then(forgetLock).catch((e: unknown) => setError(errorText(e, "Couldn't sign out"))); }} />
    </ScrollView>
  );
}
