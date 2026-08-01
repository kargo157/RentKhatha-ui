import { View, Text, ScrollView, Pressable } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { api, rupees, type Tenancy } from "../../src/lib/api";
import { Icon, Eyebrow, Loading, ErrorState, Empty, pullToRefresh } from "../../src/components/ui";
import { C, s } from "../../src/theme";

interface ArchivedTenant extends Tenancy {
  unitLabel?: string | null;
  settlement: {
    move_out_date: string;
    deposit_held: number;
    unpaid_rent_deducted: number;
    refund_amount: number;
    deductions: { label: string; amount: number }[];
  } | null;
}

export default function TenantArchive() {
  const router = useRouter();

  const archived = useQuery({
    queryKey: ["archived-tenants"],
    queryFn: () => api.get<ArchivedTenant[]>("/tenants/archived"),
  });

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
          <Text style={s.abTitle}>Past tenants</Text>
          <Text style={s.abSub}>Nothing is ever deleted</Text>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={s.scroll}
        refreshControl={pullToRefresh(archived)}
      >
        {archived.isLoading && <Loading />}
        {archived.error && (
          <ErrorState message={(archived.error as Error).message} onRetry={() => void archived.refetch()} />
        )}

        {archived.data?.length === 0 && (
          <Empty
            icon="arch"
            title="No past tenants"
            body="Once you settle a move-out, that tenant's full history stays here for good."
          />
        )}

        {(archived.data ?? []).map((t) => (
          <Pressable
            key={t.id}
            accessibilityRole="button"
            style={({ pressed }) => [s.card, s.gap, pressed && { opacity: 0.85 }]}
            onPress={() => router.push(`/tenants/${t.id}`)}
          >
            <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 11 }}>
              <View style={[s.av, { backgroundColor: C.paper2 }]}>
                <Icon n="arch" size={14} color={C.ink2} />
              </View>
              <View style={s.tx}>
                <Text style={s.txTitle}>{t.name}</Text>
                <Text style={s.txSub}>
                  Unit {t.unitLabel ?? "—"} · {t.move_in_date} → {t.move_out_date ?? "—"}
                </Text>
              </View>
              <Icon n="chev" color={C.ink4} />
            </View>

            {t.settlement && (
              <View style={[s.lg, { marginTop: 11 }]}>
                <View style={s.lr}>
                  <Text style={s.lrLabel}>Deposit held</Text>
                  <Text style={s.lrValue}>{rupees(t.settlement.deposit_held)}</Text>
                </View>
                {t.settlement.unpaid_rent_deducted > 0 && (
                  <View style={s.lr}>
                    <Text style={s.lrLabel}>Unpaid rent</Text>
                    <Text style={[s.lrValue, { color: C.lac }]}>− {rupees(t.settlement.unpaid_rent_deducted)}</Text>
                  </View>
                )}
                {t.settlement.deductions.map((d, i) => (
                  <View key={i} style={s.lr}>
                    <Text style={s.lrLabel}>{d.label}</Text>
                    <Text style={[s.lrValue, { color: C.lac }]}>− {rupees(d.amount)}</Text>
                  </View>
                ))}
                <View style={[s.lr, s.lrTotal, s.lrLast]}>
                  <Text style={s.lrLabel}>Refunded</Text>
                  <Text style={[s.lrValue, s.lrTotalValue, { color: C.settled }]}>
                    {rupees(t.settlement.refund_amount)}
                  </Text>
                </View>
              </View>
            )}
          </Pressable>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}
