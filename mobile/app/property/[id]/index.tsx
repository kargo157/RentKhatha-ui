import { useState } from "react";
import { View, Text, ScrollView, Pressable } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { api, rupees, currentMonth, monthLabel, type Property, type TenantLine } from "../../../src/lib/api";
import { Icon, Chip, Btn, Eyebrow, Loading, ErrorState, pullToRefresh } from "../../../src/components/ui";
import { C, s } from "../../../src/theme";

interface PropertyDetailResponse {
  property: Property;
  units: { id: string; label: string }[];
}

type Tab = "units" | "charges" | "history";

export default function PropertyDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("units");

  const detail = useQuery({
    queryKey: ["property", id],
    queryFn: () => api.get<PropertyDetailResponse>(`/properties/${id}`),
    enabled: !!id,
  });
  const tenants = useQuery({
    queryKey: ["property-tenants", id],
    queryFn: () => api.get<TenantLine[]>(`/properties/${id}/tenants`),
    enabled: !!id,
  });

  const units = detail.data?.units ?? [];
  const occupied = tenants.data?.length ?? 0;
  const totalOutstanding = (tenants.data ?? []).reduce((sum, t) => sum + t.ledger.rentBalance, 0);

  return (
    <SafeAreaView style={s.screen} edges={["top"]}>
      <View style={[s.ab, s.abRule]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back"
          style={[s.iconBtn, s.backBtn]}
          onPress={() => (router.canGoBack() ? router.back() : router.replace("/properties"))}
        >
          <Icon n="back" size={14} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={s.abTitle}>{detail.data?.property.name ?? "Property"}</Text>
          <Text style={s.abSub}>
            {occupied} of {units.length} occupied
          </Text>
        </View>
      </View>

      <View style={{ paddingHorizontal: 18 }}>
        <View style={s.seg}>
          {(
            [
              { k: "units" as Tab, label: "Units" },
              { k: "charges" as Tab, label: "Charges" },
              { k: "history" as Tab, label: "History" },
            ]
          ).map((t) => (
            <Pressable
              key={t.k}
              accessibilityRole="button"
              style={[s.segBtn, tab === t.k && s.segBtnOn]}
              onPress={() => setTab(t.k)}
            >
              <Text style={[s.segText, tab === t.k && s.segTextOn]}>{t.label}</Text>
            </Pressable>
          ))}
        </View>
      </View>

      <ScrollView
        contentContainerStyle={s.scroll}
        refreshControl={pullToRefresh(detail, tenants)}
      >
        {(detail.isLoading || tenants.isLoading) && <Loading />}
        {detail.error && <ErrorState message={(detail.error as Error).message} onRetry={() => void detail.refetch()} />}

        {detail.data && tab === "units" && (
          <>
            <Eyebrow label="Units" count={units.length} />
            <View style={s.cardRows}>
              {units.map((u, i) => {
                const t = tenants.data?.find((x) => x.unitLabel === u.label);
                const overdue = !!t && t.ledger.rentBalance > 0;
                return (
                  <Pressable
                    key={u.id}
                    accessibilityRole="button"
                    style={({ pressed }) => [s.row, i === units.length - 1 && s.rowLast, pressed && { opacity: 0.6 }]}
                    onPress={() => router.push(`/unit/${u.id}`)}
                  >
                    <View style={[s.av, { backgroundColor: overdue ? C.lacSoft : t ? C.settledSoft : C.paper2 }]}>
                      <Text style={[s.avText, { color: overdue ? C.lac : t ? C.settled : C.ink2 }]}>{u.label}</Text>
                    </View>
                    <View style={s.tx}>
                      {t ? (
                        <>
                          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                            <Text style={s.txTitle} numberOfLines={1}>
                              {t.name}
                            </Text>
                            {t.is_offline === 1 && (
                              <Chip kind="neut" tiny>
                                No app
                              </Chip>
                            )}
                          </View>
                          <Text style={[s.txSub, s.mono]}>{rupees(t.ledger.rentBalance)} outstanding</Text>
                        </>
                      ) : (
                        <>
                          <Text style={[s.txTitle, { color: C.ink4 }]}>Vacant</Text>
                          <Text style={s.txSub}>Tap to add a tenant</Text>
                        </>
                      )}
                    </View>
                    {t && <Chip kind={overdue ? "over" : "paid"}>{overdue ? "Due" : "Paid"}</Chip>}
                  </Pressable>
                );
              })}
            </View>
          </>
        )}

        {detail.data && tab === "charges" && (
          <>
            <Eyebrow label="Shared charges" />
            <View style={s.card}>
              <Text style={{ fontSize: 13, color: C.ink2, lineHeight: 19 }}>
                Water and cleaning are entered once for the whole building, then split evenly across every unit that was
                occupied at any point in the month.
              </Text>
              <Btn
                title={`Enter ${monthLabel(currentMonth()).split(" ")[0]} charges`}
                onPress={() => router.push(`/property/${id}/charges`)}
                style={{ marginTop: 14 }}
              />
            </View>
          </>
        )}

        {detail.data && tab === "history" && (
          <>
            <Eyebrow label="This month" />
            <View style={s.lg}>
              <View style={s.lr}>
                <Text style={s.lrLabel}>Occupied units</Text>
                <Text style={s.lrValue}>
                  {occupied} of {units.length}
                </Text>
              </View>
              <View style={s.lr}>
                <Text style={s.lrLabel}>Tenants owing</Text>
                <Text style={s.lrValue}>{(tenants.data ?? []).filter((t) => t.ledger.rentBalance > 0).length}</Text>
              </View>
              <View style={[s.lr, s.lrTotal, s.lrLast]}>
                <Text style={s.lrLabel}>Outstanding</Text>
                <Text style={[s.lrValue, s.lrTotalValue, { color: totalOutstanding > 0 ? C.lac : C.settled }]}>
                  {rupees(totalOutstanding)}
                </Text>
              </View>
            </View>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
