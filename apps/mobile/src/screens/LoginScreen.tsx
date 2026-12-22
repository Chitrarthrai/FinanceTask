import { useState } from "react";
import { signIn, useApiClient } from "@financetask/api";
import { Pressable, Text, TextInput, View } from "react-native";

const field = "min-h-[44px] rounded-md border border-border bg-surface1 px-s3 text-text";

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
      setError(err instanceof Error ? err.message : "Couldn't sign in");
    } finally {
      setBusy(false);
    }
  };

  const tryDemo = () => {
    if (!demo.email || !demo.password) setError("The demo isn't available right now");
    else void submit(demo.email, demo.password);
  };

  return (
    <View className="flex-1 justify-center gap-s4 p-s5">
      <Text accessibilityRole="header" className="text-h1 font-bold text-text">FinanceTask</Text>
      <TextInput className={field} accessibilityLabel="Email" placeholder="Email" autoCapitalize="none" autoComplete="email" keyboardType="email-address" value={email} onChangeText={setEmail} />
      <TextInput className={field} accessibilityLabel="Password" placeholder="Password" secureTextEntry autoCapitalize="none" autoComplete="current-password" value={password} onChangeText={setPassword} />
      {error && <Text accessibilityRole="alert" className="text-danger">{error}</Text>}
      <Pressable accessibilityRole="button" disabled={busy || !email || !password} onPress={() => void submit(email, password)} className="min-h-[44px] items-center justify-center rounded-md bg-primary disabled:opacity-60">
        <Text className="text-onPrimary">{busy ? "Signing in…" : "Sign in"}</Text>
      </Pressable>
      <Pressable accessibilityRole="button" disabled={busy} onPress={tryDemo} className="min-h-[44px] items-center justify-center rounded-md border border-border disabled:opacity-60">
        <Text className="text-text">Try the demo</Text>
      </Pressable>
    </View>
  );
}
