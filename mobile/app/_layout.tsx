import { useEffect, useMemo } from "react";
import { Stack, useRouter, useSegments } from "expo-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { View, ActivityIndicator } from "react-native";
import { useMe } from "../src/lib/auth";
import { C } from "../src/theme";

// Sends the user to the right place based on auth state and role. Runs on
// every segment change, so a sign-out anywhere in the tree bounces to login.
function RootNavigator() {
  const me = useMe();
  const segments = useSegments();
  const router = useRouter();

  useEffect(() => {
    if (me.isLoading) return;
    const inAuth = segments[0] === "(auth)";

    if (!me.data && !inAuth) {
      router.replace("/(auth)/login");
    } else if (me.data && inAuth) {
      router.replace(me.data.role === "owner" ? "/(owner)" : "/tenant");
    }
  }, [me.data, me.isLoading, segments, router]);

  if (me.isLoading) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: C.card }}>
        <ActivityIndicator color={C.ink} />
      </View>
    );
  }

  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: C.card } }} />;
}

export default function RootLayout() {
  const qc = useMemo(
    () =>
      new QueryClient({
        defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } },
      }),
    []
  );

  return (
    <QueryClientProvider client={qc}>
      <SafeAreaProvider>
        <StatusBar style="dark" />
        <RootNavigator />
      </SafeAreaProvider>
    </QueryClientProvider>
  );
}
