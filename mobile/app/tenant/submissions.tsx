import { View, Text, ScrollView } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { api, rupees, type MyTenancy, type Payment } from "../../src/lib/api";
import { Icon, Btn, Chip, Eyebrow, Loading, ErrorState, Empty, Banner, pullToRefresh } from "../../src/components/ui";
import { C, s } from "../../src/theme";

export default function Submissions() {
  const router = useRouter();

  const mine = useQuery({
    queryKey: ["my-tenancies"],
    queryFn: () => api.get<MyTenancy[]>("/me/tenancies"),
  });
  const tenancyId = mine.data?.[0]?.tenancy.id;

  const payments = useQuery({
    queryKey: ["my-payments", tenancyId],
    queryFn: () => api.get<Payment[]>(`/tenants/${tenancyId}/payments`),
    enabled: !!tenancyId,
  });

  // Only proofs go through review — gateway payments are auto-approved.
  const proofs = (payments.data ?? []).filter((p) => p.method === "screenshot");

  return (
    <SafeAreaView style={s.screen} edges={["top"]}>
      <View style={s.ab}>
        <View style={{ flex: 1 }}>
          <Text style={s.abTitle}>Your proofs</Text>
          <Text style={s.abSub}>{proofs.length} submitted</Text>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={s.scroll}
        refreshControl={pullToRefresh(mine, payments)}
      >
        {(mine.isLoading || payments.isLoading) && <Loading />}
        {mine.error && <ErrorState message={(mine.error as Error).message} onRetry={() => void mine.refetch()} />}

        {payments.data && proofs.length === 0 && (
          <Empty
            icon="cam"
            title="No proofs sent"
            body="When you pay by UPI or cash outside the app, send a screenshot here so your owner can approve it."
            action={<Btn title="Send a proof" icon="cam" onPress={() => router.push("/tenant/upload-proof")} />}
          />
        )}

        {proofs.length > 0 && (
          <>
            <Eyebrow label="Submissions" count={proofs.length} />
            {proofs.map((p) => (
              <View key={p.id} style={[s.card, s.gap]}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 11 }}>
                  <View
                    style={[
                      s.av,
                      {
                        backgroundColor:
                          p.status === "approved" ? C.settledSoft : p.status === "rejected" ? C.lacSoft : C.dueSoft,
                      },
                    ]}
                  >
                    <Icon
                      n={p.status === "approved" ? "check" : p.status === "rejected" ? "x" : "info"}
                      size={14}
                      color={p.status === "approved" ? C.settled : p.status === "rejected" ? C.lac : C.due}
                    />
                  </View>
                  <View style={s.tx}>
                    <Text style={[s.txTitle, { textTransform: "capitalize" }]}>{p.type} payment</Text>
                    <Text style={s.txSub}>
                      {new Date(p.created_at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}
                    </Text>
                  </View>
                  <View style={s.rt}>
                    <Text style={s.amt}>{rupees(p.amount)}</Text>
                    <Chip kind={p.status === "approved" ? "paid" : p.status === "rejected" ? "over" : "due"} tiny>
                      {p.status.replace("_", " ")}
                    </Chip>
                  </View>
                </View>

                {p.note && (
                  <Text style={{ fontSize: 12, color: C.ink3, marginTop: 9, fontStyle: "italic" }}>"{p.note}"</Text>
                )}

                {p.status === "rejected" && (
                  <View style={{ marginTop: 11 }}>
                    <Banner tone="lac" title="Your owner rejected this">
                      {(p as Payment & { rejection_note?: string | null }).rejection_note ??
                        "No reason was given. Send a clearer screenshot."}
                    </Banner>
                    <Btn
                      title="Send a new proof"
                      variant="ghost"
                      small
                      icon="cam"
                      onPress={() => router.push("/tenant/upload-proof")}
                      style={{ marginTop: 9 }}
                    />
                  </View>
                )}

                {p.status === "pending_review" && (
                  <Text style={[s.hint, { marginTop: 9 }]}>
                    Waiting on your owner. Your balance changes only once they approve.
                  </Text>
                )}
              </View>
            ))}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
