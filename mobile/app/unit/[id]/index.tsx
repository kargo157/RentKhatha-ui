import { View, Text, ScrollView, Pressable } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { api, rupees, type Ledger, type Tenancy } from "../../../src/lib/api";
import { Icon, Chip, Btn, Eyebrow, Loading, ErrorState, Empty, pullToRefresh } from "../../../src/components/ui";
import { C, s } from "../../../src/theme";

interface Occupant extends Tenancy {
  ledger: Ledger;
}

interface UnitDetailResponse {
  unit: { id: string; label: string };
  property: { id: string; name: string; city: string };
  tenancies: Occupant[];
}

export default function UnitDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();

  const detail = useQuery({
    queryKey: ["unit", id],
    queryFn: () => api.get<UnitDetailResponse>(`/units/${id}`),
    enabled: !!id,
  });

  const d = detail.data;
  const occupants = d?.tenancies ?? [];
  // Only the primary payer is billed and reminded; roommates ride along.
  const primary = occupants.find((t) => t.is_primary_payer === 1);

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
          <Text style={s.abTitle}>{d ? `Unit ${d.unit.label}` : "Unit"}</Text>
          {d && <Text style={s.abSub}>{d.property.name}</Text>}
        </View>
      </View>

      <ScrollView
        contentContainerStyle={s.scroll}
        refreshControl={pullToRefresh(detail)}
      >
        {detail.isLoading && <Loading />}
        {detail.error && (
          <ErrorState message={(detail.error as Error).message} onRetry={() => void detail.refetch()} />
        )}

        {d && occupants.length === 0 && (
          <Empty
            icon="user"
            title="Vacant"
            body="No one is living here yet. Add a tenant to start tracking their rent."
            action={<Btn title="Add tenant" icon="plus" onPress={() => router.push(`/unit/${id}/add-tenant`)} />}
          />
        )}

        {d && occupants.length > 0 && (
          <>
            {primary && (
              <View style={[s.hero, { backgroundColor: primary.ledger.rentBalance > 0 ? C.lac : C.settled }]}>
                <View style={[s.heroStripe, { backgroundColor: "rgba(255,255,255,0.5)" }]} />
                <Text style={s.heroLabel}>
                  {primary.ledger.rentBalance > 0 ? "OUTSTANDING" : "SETTLED"}
                </Text>
                <Text style={s.heroFig}>{rupees(primary.ledger.rentBalance)}</Text>
                <Text style={s.heroSub}>
                  {primary.name} · rent {rupees(primary.rent_amount)}
                </Text>
              </View>
            )}

            <Eyebrow label="Occupants" count={occupants.length} />
            <View style={s.cardRows}>
              {occupants.map((t, i) => (
                <Pressable
                  key={t.id}
                  accessibilityRole="button"
                  style={({ pressed }) => [
                    s.row,
                    i === occupants.length - 1 && s.rowLast,
                    pressed && { opacity: 0.6 },
                  ]}
                  onPress={() => router.push(`/tenants/${t.id}`)}
                >
                  <View style={[s.av, { backgroundColor: t.is_offline === 1 ? C.paper2 : C.settledSoft }]}>
                    <Icon n="user" size={14} color={t.is_offline === 1 ? C.ink2 : C.settled} />
                  </View>
                  <View style={s.tx}>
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
                    <Text style={s.txSub}>
                      {t.is_primary_payer === 1 ? "Primary payer · billed monthly" : "Roommate · not billed"}
                    </Text>
                  </View>
                  <Icon n="chev" color={C.ink4} />
                </Pressable>
              ))}
            </View>

            <Eyebrow label="Deposit" />
            <View style={s.card}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" }}>
                <Text style={{ fontSize: 12.5, color: C.ink3 }}>Collected</Text>
                <Text style={[s.amt, { fontSize: 17 }]}>
                  {rupees(primary?.ledger.depositCollected ?? 0)}{" "}
                  <Text style={{ color: C.ink4, fontSize: 13 }}>of {rupees(primary?.ledger.depositTarget ?? 0)}</Text>
                </Text>
              </View>
              <View style={s.bar}>
                <View
                  style={[
                    s.barFill,
                    {
                      width: `${
                        primary && primary.ledger.depositTarget > 0
                          ? Math.min(100, (primary.ledger.depositCollected / primary.ledger.depositTarget) * 100)
                          : 0
                      }%`,
                    },
                  ]}
                />
              </View>
            </View>

            <Btn
              title="Add a roommate"
              variant="ghost"
              icon="plus"
              onPress={() => router.push({ pathname: `/unit/${id}/add-tenant`, params: { asRoommate: "1" } })}
              style={{ marginTop: 18 }}
            />
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
