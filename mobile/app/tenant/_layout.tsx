import { Tabs } from "expo-router";
import { Icon } from "../../src/components/ui";
import { C } from "../../src/theme";

export default function TenantLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: C.ink,
        tabBarInactiveTintColor: C.ink4,
        tabBarStyle: { borderTopColor: C.line, backgroundColor: C.card, height: 62, paddingTop: 6, paddingBottom: 8 },
        tabBarLabelStyle: { fontSize: 9.5, fontWeight: "700" },
      }}
    >
      <Tabs.Screen name="index" options={{ title: "Home", tabBarIcon: ({ color }) => <Icon n="home" color={color} /> }} />
      <Tabs.Screen
        name="history"
        options={{ title: "History", tabBarIcon: ({ color }) => <Icon n="hist" color={color} /> }}
      />
      <Tabs.Screen
        name="submissions"
        options={{ title: "Proofs", tabBarIcon: ({ color }) => <Icon n="rcpt" color={color} /> }}
      />
      <Tabs.Screen
        name="deposit"
        options={{ title: "Deposit", tabBarIcon: ({ color }) => <Icon n="wallet" color={color} /> }}
      />
      <Tabs.Screen
        name="settings"
        options={{ title: "Settings", tabBarIcon: ({ color }) => <Icon n="gear" color={color} /> }}
      />
      {/* Flows pushed on top of the tabs, not tabs themselves. */}
      <Tabs.Screen name="upload-proof" options={{ href: null }} />
      <Tabs.Screen name="pay" options={{ href: null }} />
    </Tabs>
  );
}
