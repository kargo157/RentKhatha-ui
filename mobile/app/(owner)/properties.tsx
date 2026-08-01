import { View, Text, ScrollView, Pressable } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { api, type Property } from "../../src/lib/api";
import { Icon, Chip, Btn, Eyebrow, Loading, ErrorState, Empty, pullToRefresh } from "../../src/components/ui";
import { C, s } from "../../src/theme";

export default function Properties() {
  const router = useRouter();
  const { data, isLoading, error, refetch, isRefetching } = useQuery({
    queryKey: ["properties"],
    queryFn: () => api.get<Property[]>("/properties"),
  });

  return (
    <SafeAreaView style={s.screen} edges={["top"]}>
      <View style={s.ab}>
        <Text style={s.abTitle}>Properties</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Add property"
          style={[s.iconBtn, s.backBtn]}
          onPress={() => router.push("/property/new")}
        >
          <Icon n="plus" size={16} />
        </Pressable>
      </View>
      <ScrollView
        contentContainerStyle={s.scroll}
        refreshControl={pullToRefresh({ refetch, isRefetching })}
      >
        {isLoading && <Loading />}
        {error && <ErrorState message={(error as Error).message} onRetry={() => void refetch()} />}
        {data?.length === 0 && (
          <Empty
            icon="bldg"
            title="No properties yet"
            body="Properties you add will appear here with their occupancy and collection status."
            action={<Btn title="Add a property" icon="plus" onPress={() => router.push("/property/new")} />}
          />
        )}
        {data?.map((p, i) => (
          <Pressable
            key={p.id}
            accessibilityRole="button"
            style={({ pressed }) => [s.card, i > 0 && s.gap, pressed && { opacity: 0.85 }]}
            onPress={() => router.push(`/property/${p.id}`)}
          >
            <View style={{ flexDirection: "row", gap: 11, alignItems: "flex-start" }}>
              <View style={{ width: 38, height: 38, borderRadius: 10, backgroundColor: C.ink, alignItems: "center", justifyContent: "center" }}>
                <Icon n="bldg" color="#fff" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ fontFamily: s.displayMd.fontFamily, fontWeight: "700", fontSize: 16, color: C.ink }}>{p.name}</Text>
                <Text style={{ fontSize: 11.5, color: C.ink3, marginTop: 2 }}>
                  {p.address}, {p.city}
                </Text>
              </View>
              <Chip kind="neut">{`${p.unitCount ?? 0} units`}</Chip>
            </View>
          </Pressable>
        ))}

        {!!data?.length && (
          <>
            <Eyebrow label="Manage" />
            <View style={s.cardRows}>
              {(
                [
                  { icon: "link", title: "Pending invites", body: "Tenants who haven't joined yet", href: "/invites" },
                  { icon: "arch", title: "Past tenants", body: "Settled move-outs and their statements", href: "/tenants/archive" },
                ]
              ).map((row, i, arr) => (
                <Pressable
                  key={row.href}
                  accessibilityRole="button"
                  style={({ pressed }) => [s.row, i === arr.length - 1 && s.rowLast, pressed && { opacity: 0.6 }]}
                  onPress={() => router.push(row.href)}
                >
                  <View style={s.av}>
                    <Icon n={row.icon} size={14} />
                  </View>
                  <View style={s.tx}>
                    <Text style={s.txTitle}>{row.title}</Text>
                    <Text style={s.txSub}>{row.body}</Text>
                  </View>
                  <Icon n="chev" color={C.ink4} />
                </Pressable>
              ))}
            </View>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
