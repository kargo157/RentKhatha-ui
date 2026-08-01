import { View, Text, ScrollView } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { api, rupees, type MyTenancy, type Payment } from "../../src/lib/api";
import { Icon, Btn, Eyebrow, Loading, ErrorState, Empty, pullToRefresh } from "../../src/components/ui";
import { C, s } from "../../src/theme";

export default function TenantDeposit() {
  const router = useRouter();

  const mine = useQuery({
    queryKey: ["my-tenancies"],
    queryFn: () => api.get<MyTenancy[]>("/me/tenancies"),
  });
  const t = mine.data?.[0];
  const tenancyId = t?.tenancy.id;

  const payments = useQuery({
    queryKey: ["my-payments", tenancyId],
    queryFn: () => api.get<Payment[]>(`/tenants/${tenancyId}/payments`),
    enabled: !!tenancyId,
  });

  const instalments = (payments.data ?? []).filter((p) => p.type === "deposit" && p.status === "approved");
  const pct =
    t && t.ledger.depositTarget > 0
      ? Math.min(100, (t.ledger.depositCollected / t.ledger.depositTarget) * 100)
      : 0;

  return (
    <SafeAreaView style={s.screen} edges={["top"]}>
      <View style={s.ab}>
        <Text style={s.abTitle}>Security deposit</Text>
      </View>

      <ScrollView
        contentContainerStyle={s.scroll}
        refreshControl={pullToRefresh(mine, payments)}
      >
        {mine.isLoading && <Loading />}
        {mine.error && <ErrorState message={(mine.error as Error).message} onRetry={() => void mine.refetch()} />}

        {mine.data && mine.data.length === 0 && (
          <Empty icon="wallet" title="No tenancy yet" body="Your deposit will appear here once you're added to a unit." />
        )}

        {t && (
          <>
            <View
              style={[
                s.hero,
                { backgroundColor: t.ledger.depositRemaining > 0 ? C.ink : C.settled },
              ]}
            >
              <View style={[s.heroStripe, { backgroundColor: "rgba(255,255,255,0.5)" }]} />
              <Text style={s.heroLabel}>
                {t.ledger.depositRemaining > 0 ? "STILL TO PAY" : "FULLY PAID"}
              </Text>
              <Text style={s.heroFig}>{rupees(t.ledger.depositRemaining)}</Text>
              <Text style={s.heroSub}>
                {rupees(t.ledger.depositCollected)} of {rupees(t.ledger.depositTarget)} collected
              </Text>
              <View style={[s.bar, s.barOnInk]}>
                <View style={[s.barFill, { width: `${pct}%` }]} />
              </View>
            </View>

            <Eyebrow label="Instalments" count={instalments.length} />
            <View style={s.cardRows}>
              {instalments.length === 0 && (
                <Text style={{ paddingVertical: 16, fontSize: 12.5, color: C.ink3, textAlign: "center" }}>
                  No deposit instalments recorded yet.
                </Text>
              )}
              {instalments.map((p, i) => (
                <View key={p.id} style={[s.row, i === instalments.length - 1 && s.rowLast]}>
                  <View style={[s.av, { backgroundColor: C.settledSoft }]}>
                    <Icon n="check" size={14} color={C.settled} />
                  </View>
                  <View style={s.tx}>
                    <Text style={[s.txTitle, { textTransform: "capitalize" }]}>{p.method}</Text>
                    <Text style={s.txSub}>
                      {new Date(p.created_at).toLocaleDateString("en-IN", {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                      })}
                    </Text>
                  </View>
                  <Text style={[s.amt, { color: C.settled }]}>{rupees(p.amount)}</Text>
                </View>
              ))}
            </View>

            {t.ledger.depositRemaining > 0 && (
              <View style={s.btnRow}>
                <Btn
                  title="Send proof"
                  variant="ghost"
                  icon="cam"
                  onPress={() => router.push("/tenant/upload-proof")}
                  style={{ flex: 1 }}
                />
                <Btn
                  title="Pay instalment"
                  onPress={() => router.push("/tenant/pay?type=deposit")}
                  style={{ flex: 1.2 }}
                />
              </View>
            )}

            {t.tenancy.status === "archived" && (
              <>
                <Eyebrow label="Move-out settlement" />
                <Text style={[s.hint, { marginTop: 2 }]}>
                  Your tenancy is closed. Ask your owner for the settlement statement.
                </Text>
              </>
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
