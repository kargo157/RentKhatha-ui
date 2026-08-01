import { Tabs } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { api, currentMonth, type Dashboard } from "../../src/lib/api";
import { Icon } from "../../src/components/ui";
import { C } from "../../src/theme";

export default function OwnerLayout() {
  // Powers the review-queue badge on the tab bar.
  const dash = useQuery({
    queryKey: ["dashboard", currentMonth()],
    queryFn: () => api.get<Dashboard>(`/dashboard?month=${currentMonth()}`),
  });
  const pending = dash.data?.pendingReviewCount ?? 0;

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: C.ink,
        tabBarInactiveTintColor: C.ink4,
        tabBarStyle: { borderTopColor: C.line, backgroundColor: C.card, height: 62, paddingTop: 6, paddingBottom: 8 },
        tabBarLabelStyle: { fontSize: 9.5, fontWeight: "700" },
        tabBarBadgeStyle: { backgroundColor: C.lac, fontSize: 9, fontWeight: "800" },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{ title: "Khata", tabBarIcon: ({ color }) => <Icon n="home" color={color} /> }}
      />
      <Tabs.Screen
        name="properties"
        options={{ title: "Properties", tabBarIcon: ({ color }) => <Icon n="bldg" color={color} /> }}
      />
      <Tabs.Screen
        name="reviews"
        options={{
          title: "Review",
          tabBarIcon: ({ color }) => <Icon n="checkc" color={color} />,
          tabBarBadge: pending > 0 ? pending : undefined,
        }}
      />
      <Tabs.Screen
        name="ask"
        options={{ title: "Ask", tabBarIcon: ({ color }) => <Icon n="spark" color={color} /> }}
      />
      <Tabs.Screen
        name="settings"
        options={{ title: "Settings", tabBarIcon: ({ color }) => <Icon n="gear" color={color} /> }}
      />
    </Tabs>
  );
}
