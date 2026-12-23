import { useState } from "react";
import { signIn, useApiClient } from "@financetask/api";
import { errorText } from "@financetask/core";
import { ScrollView, View } from "react-native";
import { Button, Card, Field, T } from "../ui/kit";
import { Orb } from "../ui/Orb";

export function LoginScreen({ demo }: { demo: { email?: string; password?: string } }) {
  const client = useApiClient();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // On success the auth listener in App swaps the screen, so there is nothing to do here.
  const submit = async (e: string, p: string) => {
    setBusy(true);
    setError(null);
    try {
      await signIn(client, e, p);
    } catch (err) {
      setError(errorText(err, "Couldn't sign in"));
    } finally {
      setBusy(false);
    }
  };

  const tryDemo = () => {
    if (!demo.email || !demo.password) setError("The demo isn't available right now");
    else void submit(demo.email, demo.password);
  };

  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, justifyContent: "center", padding: 20, gap: 20 }}>
      <View className="items-center gap-s3">
        <Orb state="normal" fill={0.5} size={150} />
        <T font="display" accessibilityRole="header" className="text-h1 text-text">FinanceTask</T>
        <T className="text-center text-text2">Know what you can spend today.</T>
      </View>
      <Card className="gap-s4">
        <Field label="Email" autoCapitalize="none" autoComplete="email" keyboardType="email-address" value={email} onChangeText={setEmail} />
        <Field label="Password" secureTextEntry autoCapitalize="none" autoComplete="current-password" value={password} onChangeText={setPassword} />
        {error && <T accessibilityRole="alert" className="text-small text-danger">{error}</T>}
        <Button label={busy ? "Signing in…" : "Sign in"} busy={busy} disabled={busy || !email || !password} onPress={() => void submit(email, password)} />
        <Button kind="outline" label="Try the demo" disabled={busy} onPress={tryDemo} />
      </Card>
    </ScrollView>
  );
}
