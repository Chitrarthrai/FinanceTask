import { useState } from "react";
import { ApiError, requestPasswordReset, resendConfirmation, signIn, signUp, useApiClient } from "@financetask/api";
import { errorText } from "@financetask/core";
import { ScrollView, View } from "react-native";
import { Button, Card, Choice, Field, T } from "../ui/kit";
import { Orb } from "../ui/Orb";

type Mode = "signin" | "signup" | "forgot";

function message(e: unknown): string {
  const code = e instanceof ApiError ? e.code : undefined;
  if (code === "invalid_credentials") return "Wrong email or password.";
  if (code === "email_not_confirmed") return "Confirm your email first: open the link we sent you.";
  if (code === "over_email_send_rate_limit") return "We can't send another email just yet. Wait a minute, then try again.";
  if (code?.startsWith("over_")) return "Too many tries. Signing in is paused for a few minutes.";
  if (code === "user_already_exists" || code === "email_exists") return "This address already has an account. Sign in instead.";
  if (code === "email_address_invalid") return "That email address doesn't look right.";
  if (code === "weak_password") return "That password is too easy to guess. Use at least 10 characters, with letters and numbers.";
  return errorText(e, "Something went wrong. Check your connection and try again.");
}

/** `site`: the website's address. The links in our emails open there, so without it a password can't be reset from here. */
export function LoginScreen({ demo, site }: { demo: { email?: string; password?: string }; site?: string }) {
  const client = useApiClient();
  const [mode, setMode] = useState<Mode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<{ kind: "confirm" | "reset"; email: string; again?: boolean } | null>(null);

  // On a sign-in the auth listener in App swaps the screen, so there is nothing to do here.
  const run = async (what: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try { await what(); } catch (e) { setError(message(e)); } finally { setBusy(false); }
  };
  const go = (m: Mode) => { setMode(m); setError(null); setSent(null); };
  const to = email.trim();
  const submit = () => {
    if (mode === "signup" && (password.length < 10 || password.trim().toLowerCase() === to.toLowerCase())) return setError("Use at least 10 characters, and not your email.");
    void run(async () => {
      if (mode === "signin") return signIn(client, to, password);
      if (mode === "forgot") { await requestPasswordReset(client, to, `${site}/reset-password`); setSent({ kind: "reset", email: to }); }
      else if (!(await signUp(client, to, password, site))) setSent({ kind: "confirm", email: to });
    });
  };
  const again = (s: NonNullable<typeof sent>) => run(async () => {
    if (s.kind === "reset") await requestPasswordReset(client, s.email, `${site}/reset-password`);
    else await resendConfirmation(client, s.email, site);
    setSent({ ...s, again: true });
  });
  const tryDemo = () => {
    const { email: e, password: p } = demo;
    if (!e || !p) setError("The demo isn't available right now");
    else void run(() => signIn(client, e, p));
  };
  const wrong = error && <T accessibilityRole="alert" className="text-small text-danger">{error}</T>;

  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, justifyContent: "center", padding: 20, gap: 20 }}>
      <View className="items-center gap-s3">
        <Orb state="normal" fill={0.5} size={150} />
        <T font="display" accessibilityRole="header" className="text-h1 text-text">FinanceTask</T>
        <T className="text-center text-text2">Know what you can spend today.</T>
      </View>
      {sent ? (
        <Card className="gap-s3">
          <T font="semibold" accessibilityRole="header">{sent.again ? "Sent again" : "Check your inbox"}</T>
          <T accessibilityLiveRegion="polite" className="text-small text-text2">{sent.kind === "reset" ? `If ${sent.email} has an account, a link to choose a new password is on its way. It opens on the website; then sign in here.` : `We sent a link to ${sent.email}. Open it to finish creating your account, then sign in here.`}</T>
          <T className="text-caption text-text2">{`Not there? Look in Spam or Promotions.${sent.kind === "confirm" ? " If this address already has an account, no email comes: sign in instead." : ""}`}</T>
          {wrong}
          <Button label="Back to sign in" onPress={() => go("signin")} />
          <Button kind="outline" label={busy ? "Sending…" : "Send it again"} disabled={busy} onPress={() => void again(sent)} />
        </Card>
      ) : (
        <Card className="gap-s4">
          {mode === "forgot" ? <T font="semibold" accessibilityRole="header">Reset your password</T> : <Choice options={[{ value: "signin", label: "Sign in" }, { value: "signup", label: "Create account" }]} value={mode} onChange={go} />}
          <Field label="Email" autoCapitalize="none" autoCorrect={false} autoComplete="email" keyboardType="email-address" value={email} onChangeText={setEmail} />
          {mode !== "forgot" && <Field label="Password" secureTextEntry autoCapitalize="none" autoComplete={mode === "signup" ? "new-password" : "current-password"} value={password} onChangeText={setPassword} />}
          {mode === "signup" && <T className="text-caption text-text2">At least 10 characters, and not your email. A long phrase is stronger than symbols.</T>}
          {wrong}
          <Button label={busy ? "One moment…" : { signin: "Sign in", signup: "Create my account", forgot: "Send reset link" }[mode]} busy={busy} disabled={busy || !to || (mode !== "forgot" && !password)} onPress={submit} />
          {mode === "signin" && site && <Button kind="text" label="Forgot password?" disabled={busy} onPress={() => go("forgot")} />}
          {mode === "forgot" && <Button kind="text" label="Back to sign in" disabled={busy} onPress={() => go("signin")} />}
          <Button kind="outline" label="Try the demo" disabled={busy} onPress={tryDemo} />
        </Card>
      )}
    </ScrollView>
  );
}
