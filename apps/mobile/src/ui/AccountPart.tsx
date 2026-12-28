import { changePassword, deleteAccount, signOut, useApiClient, type Profile } from "@financetask/api";
import { errorText, goodPassword, PASSWORD_HINT } from "@financetask/core";
import { useState } from "react";
import { Alert } from "react-native";
import { forgetLock } from "../lib/lock";
import { forgetWaiting } from "../lib/offline";
import { Button, Card, Field, T } from "./kit";

export function PasswordPart({ p }: { p: Profile }) {
  const client = useApiClient();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<{ bad: boolean; text: string } | null>(null);
  if (p.isDemo) return <Card><T className="text-text2">Off in the demo: there's no real account to protect.</T></Card>;
  const submit = async () => {
    if (!goodPassword(next, p.email)) return setSaid({ bad: true, text: `${PASSWORD_HINT}.` });
    setBusy(true); setSaid(null);
    try { await changePassword(client, current, next); setCurrent(""); setNext(""); setSaid({ bad: false, text: "Password changed." }); } catch (e) { setSaid({ bad: true, text: errorText(e, "Couldn't change the password.") }); }
    setBusy(false);
  };
  return (
    <Card className="gap-s3">
      <Field label="Current password" secureTextEntry autoCapitalize="none" autoComplete="current-password" value={current} onChangeText={setCurrent} />
      <Field label="New password" secureTextEntry autoCapitalize="none" autoComplete="new-password" value={next} onChangeText={setNext} />
      <T className="text-caption text-text2">{`${PASSWORD_HINT}. This also signs out your other devices.`}</T>
      {said && <T accessibilityRole={said.bad ? "alert" : undefined} accessibilityLiveRegion="polite" className={`text-small ${said.bad ? "text-danger" : "text-success"}`}>{said.text}</T>}
      <Button label={busy ? "Changing…" : "Change password"} busy={busy} disabled={busy || !current || !next} onPress={() => void submit()} />
    </Card>
  );
}

const WORD = "DELETE";
/** What goes, the typed word, and one last question. */
export function DeletePart({ p, onCancel }: { p: Profile; onCancel: () => void }) {
  const client = useApiClient();
  const [word, setWord] = useState("");
  const [password, setPassword] = useState("");
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (p.isDemo) return <Card><T className="text-text2">The demo account is shared by everyone trying FinanceTask, so it can't be deleted.</T></Card>;
  const remove = async () => {
    setBusy(true); setError(null);
    let clean: boolean;
    try { clean = await deleteAccount(client, password); } catch (e) {
      setBusy(false);
      // Only an answer from the server proves that nothing happened.
      const { status, code } = e as { status?: number; code?: string };
      return setError(code === "invalid_credentials" ? "That password is wrong. Nothing was removed." : code === "not_started" || Number(status) >= 400 ? "Nothing was removed and you're still signed in. Try again in a few minutes." : `We couldn't tell whether it worked. ${errorText(e, "Check your connection.")} Close the app and open it again: if you can still see your data, nothing was removed.`);
    }
    forgetWaiting();
    try { await signOut(client); await forgetLock(); } catch { /* the account is gone; the phone's sign-in ends by itself */ }
    Alert.alert("Your account is deleted", `Your money, tasks and notes are gone. Other devices lose access within an hour.${clean ? "" : " Some receipt pictures couldn't be removed just now. No one can open them without your account."}`);
  };
  return (
    <Card className="gap-s3 border-danger">
      <T font="semibold" accessibilityRole="header">What gets deleted</T>
      <T className="text-small">{"• Your budget, salary, fixed costs and bills\n• All transactions, with their receipts, and your categories\n• Your tasks and notes\n• Your profile photo, and your sign-in on every device"}</T>
      <T className="text-small text-text2">It is removed at once and can't be brought back. Our database provider's own backups can hold a copy for a while longer. If you want to keep your data, export it first: in Settings, under Your data. Receipt pictures aren't in the export, so open the ones you want to keep.</T>
      {!asking ? (
        <>
          <Field label="Type DELETE to confirm" autoCapitalize="characters" autoCorrect={false} value={word} onChangeText={setWord} />
          <Button kind="danger" label="Continue" disabled={word !== WORD} onPress={() => setAsking(true)} />
          <Button kind="text" label="Cancel" onPress={onCancel} />
        </>
      ) : (
        <>
          <T font="semibold">Delete your account now?</T>
          <T className="text-small text-text2">{`This is ${p.email ?? "your account"}. It can't be undone, and we can't restore anything later.`}</T>
          <Field label="Your password" secureTextEntry autoCapitalize="none" autoComplete="current-password" value={password} onChangeText={setPassword} />
          {error && <T accessibilityRole="alert" className="text-small text-danger">{error}</T>}
          <Button kind="danger" label={busy ? "Deleting…" : "Delete my account"} busy={busy} disabled={busy || !password} onPress={() => void remove()} />
          <Button kind="outline" label="Keep my account" disabled={busy} onPress={onCancel} />
        </>
      )}
    </Card>
  );
}
