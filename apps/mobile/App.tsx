import "./global.css";
import { ApiProvider, useSession } from "@financetask/api";
import { cssVariables } from "@financetask/ui-tokens/nativewind";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StatusBar } from "expo-status-bar";
import { vars } from "nativewind";
import { ActivityIndicator, useColorScheme, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { api, demo } from "./src/lib/api";
import { DashboardScreen } from "./src/screens/DashboardScreen";
import { LoginScreen } from "./src/screens/LoginScreen";

const queryClient = new QueryClient();
const themes = { light: vars(cssVariables[":root"]), dark: vars(cssVariables[".dark"]) };

function Root() {
  const session = useSession();
  if (session.status === "loading") return <ActivityIndicator className="flex-1" accessibilityLabel="Loading" />;
  return session.status === "signedIn" ? <DashboardScreen /> : <LoginScreen demo={demo} />;
}

export default function App() {
  const scheme = useColorScheme() === "dark" ? "dark" : "light";
  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <ApiProvider client={api}>
          <View style={themes[scheme]} className="flex-1 bg-bg">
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
