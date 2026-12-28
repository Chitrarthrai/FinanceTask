import { useEffect, useMemo } from "react";
import "./global.css";
import { Inter_400Regular } from "@expo-google-fonts/inter/400Regular";
import { Inter_500Medium } from "@expo-google-fonts/inter/500Medium";
import { Inter_600SemiBold } from "@expo-google-fonts/inter/600SemiBold";
import { SpaceGrotesk_400Regular } from "@expo-google-fonts/space-grotesk/400Regular";
import { SpaceGrotesk_600SemiBold } from "@expo-google-fonts/space-grotesk/600SemiBold";
import { SpaceGrotesk_700Bold } from "@expo-google-fonts/space-grotesk/700Bold";
import { ApiProvider, useSession } from "@financetask/api";
import { focusManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useFonts } from "expo-font";
import { StatusBar } from "expo-status-bar";
import { vars } from "nativewind";
import { ActivityIndicator, AppState, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { api, demo, site } from "./src/lib/api";
import { startOffline, useOffline } from "./src/lib/offline";
import { setWidgets } from "./src/lib/phone";
import { planReminders, showWhileOpen } from "./src/lib/reminders";
import { LoginScreen } from "./src/screens/LoginScreen";
import { MainScreen } from "./src/screens/MainScreen";
import { LockGate } from "./src/ui/LockGate";
import { Aurora } from "./src/ui/Aurora";
import { theme } from "./src/lib/prefs";
import { dropShared } from "./src/lib/share";
import { applyTheme, useVariables } from "./src/ui/theme";

// Nothing waits silently without a connection: it fails at once, and the last copy or the waiting list takes over.
const queryClient = new QueryClient({
  defaultOptions: {
    mutations: { networkMode: "always" },
    queries: { networkMode: "always", gcTime: Infinity, retry: (failures, e) => failures < 1 && Number((e as { status?: number }).status) >= 500 },
  },
});
startOffline(api, queryClient);
showWhileOpen();
// Reopening the app refetches, so yesterday's allowance is never shown as today's.
AppState.addEventListener("change", (state) => focusManager.setFocused(state === "active"));
if (theme() !== "system") applyTheme(theme());

function Root() {
  const session = useSession();
  // Someone who was signed in here, with a sign-in that is still being read or can't be renewed without a connection.
  const kept = useOffline().user !== null;
  // Signed out: nothing of the account stays on the home screen, and no reminder comes any more.
  const out = session.status === "signedOut" && !kept;
  useEffect(() => { if (out) { try { dropShared(); } catch { /* it goes with the next file */ } setWidgets(null); void planReminders([]).catch(() => undefined); } }, [out]);
  const [loaded, fontError] = useFonts({ Inter_400Regular, Inter_500Medium, Inter_600SemiBold, SpaceGrotesk_400Regular, SpaceGrotesk_600SemiBold, SpaceGrotesk_700Bold });
  // If a font fails to load the system font is used instead.
  if ((session.status === "loading" && !kept) || (!loaded && !fontError)) return <ActivityIndicator className="flex-1" accessibilityLabel="Loading" />;
  return session.status === "signedIn" || kept ? <LockGate><MainScreen /></LockGate> : <LoginScreen demo={demo} site={site} />;
}

export default function App() {
  const variables = useVariables();
  const colours = useMemo(() => vars(variables), [variables]);
  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <ApiProvider client={api}>
          <View style={colours} className="flex-1 bg-bg">
            <Aurora />
            <SafeAreaView style={{ flex: 1 }}>
              <Root />
            </SafeAreaView>
          </View>
          <StatusBar style="auto" />
        </ApiProvider>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}
