import { View, Text, ScrollView, Pressable } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { api, rupees, type PaymentDetail } from "../../src/lib/api";
import { Icon, Chip, Eyebrow, Banner, Loading, ErrorState, pullToRefresh } from "../../src/components/ui";
import { C, s } from "../../src/theme";

const METHOD: Record<string, { label: string; detail: string }> = {
  razorpay: { label: "Online payment", detail: "Paid in-app through the payment gateway" },
  screenshot: { label: "Payment proof", detail: "Tenant uploaded a screenshot for approval" },
  manual: { label: "Recorded by owner", detail: "Taken outside the app — cash, bank or UPI" },
};

const STATUS: Record<string, { chip: "paid" | "due" | "over"; label: string }> = {
  approved: { chip: "paid", label: "Paid" },
  pending_review: { chip: "due", label: "Pending review" },
  rejected: { chip: "over", label: "Rejected" },
};

export default function PaymentDetails() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();

  const detail = useQuery({
    queryKey: ["payment", id],
    queryFn: () => api.get<PaymentDetail>(`/payments/${id}`),
    enabled: !!id,
  });

  const d = detail.data;
  const p = d?.payment;
  const method = p ? METHOD[p.method] : undefined;
  const status = p ? STATUS[p.status] : undefined;
  const when = p ? new Date(p.created_at) : null;

  return (
    <SafeAreaView style={s.screen} edges={["top"]}>
      <View style={[s.ab, s.abRule]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back"
          style={[s.iconBtn, s.backBtn]}
          onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))}
        >
          <Icon n="back" size={14} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={s.abTitle}>Payment details</Text>
          {d && (
            <Text style={s.abSub}>
              {d.tenancy.name}
              {d.unit ? ` · Unit ${d.unit.label}` : ""}
            </Text>
          )}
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

        {d && p && (
          <>
            <View
              style={[
                s.hero,
                {
                  backgroundColor:
                    p.status === "approved" ? C.settled : p.status === "rejected" ? C.lac : C.ink,
                },
              ]}
            >
              <View style={[s.heroStripe, { backgroundColor: "rgba(255,255,255,0.5)" }]} />
              <Text style={s.heroLabel}>{status?.label.toUpperCase()}</Text>
              <Text style={s.heroFig}>{rupees(p.amount)}</Text>
              <Text style={s.heroSub}>
                {p.type === "rent" ? "Towards rent" : "Towards security deposit"}
              </Text>
            </View>

            <Eyebrow label="Payment information" />
            <View style={s.lg}>
              <View style={s.lr}>
                <Text style={s.lrLabel}>Amount</Text>
                <Text style={s.lrValue}>{rupees(p.amount)}</Text>
              </View>
              <View style={s.lr}>
                <Text style={s.lrLabel}>Date</Text>
                <Text style={s.lrValue}>
                  {when!.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}
                </Text>
              </View>
              <View style={s.lr}>
                <Text style={s.lrLabel}>Time</Text>
                <Text style={s.lrValue}>
                  {when!.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}
                </Text>
              </View>
              <View style={s.lr}>
                <Text style={s.lrLabel}>Method</Text>
                <Text style={[s.lrValue, { fontFamily: undefined }]}>{method?.label}</Text>
              </View>
              <View style={s.lr}>
                <Text style={s.lrLabel}>Status</Text>
                <Chip kind={status?.chip ?? "neut"}>{status?.label ?? p.status}</Chip>
              </View>
              <View style={s.lr}>
                <Text style={s.lrLabel}>Type</Text>
                <Text style={[s.lrValue, { fontFamily: undefined, textTransform: "capitalize" }]}>{p.type}</Text>
              </View>
              <View style={[s.lr, s.lrLast]}>
                <Text style={s.lrLabel}>Reference ID</Text>
                <Text style={[s.lrValue, { fontSize: 10.5 }]} numberOfLines={1}>
                  {p.id}
                </Text>
              </View>
            </View>
            <Text style={[s.hint, { marginTop: 6 }]}>{method?.detail}</Text>

            {p.note && (
              <>
                <Eyebrow label="Note" />
                <View style={s.card}>
                  <Text style={{ fontSize: 13, color: C.ink2, fontStyle: "italic", lineHeight: 19 }}>
                    "{p.note}"
                  </Text>
                </View>
              </>
            )}

            {p.status === "rejected" && (
              <View style={{ marginTop: 14 }}>
                <Banner tone="lac" title="Why this was rejected">
                  {p.rejection_note ?? "No reason was recorded."}
                </Banner>
              </View>
            )}

            {p.status === "pending_review" && (
              <View style={{ marginTop: 14 }}>
                <Banner tone="due" title="Not applied yet">
                  This payment is waiting for the owner to approve it. Nothing is deducted from the balance until
                  they do.
                </Banner>
              </View>
            )}

            {/* Allocation — only approved rent payments move money. */}
            {p.status === "approved" && p.type === "rent" && (
              <>
                <Eyebrow label="How this was applied" count={d.allocations.length} />
                {d.allocations.length === 0 && d.creditAdded === 0 ? (
                  <Text style={{ paddingVertical: 14, fontSize: 12.5, color: C.ink3, textAlign: "center" }}>
                    Nothing was outstanding when this arrived.
                  </Text>
                ) : (
                  <View style={s.lg}>
                    {d.allocations.map((a, i, arr) => (
                      <View
                        key={`${a.month ?? "opening"}-${i}`}
                        style={[s.lr, i === arr.length - 1 && d.creditAdded === 0 && s.lrLast]}
                      >
                        <Text style={s.lrLabel}>
                          {i === 0 && d.allocations.length > 1 ? "Cleared " : ""}
                          {a.label}
                        </Text>
                        <Text style={[s.lrValue, { color: C.settled }]}>{rupees(a.amount)}</Text>
                      </View>
                    ))}
                    {d.creditAdded > 0 && (
                      <View style={[s.lr, s.lrLast]}>
                        <Text style={s.lrLabel}>Kept as credit</Text>
                        <Text style={[s.lrValue, { color: C.settled }]}>{rupees(d.creditAdded)}</Text>
                      </View>
                    )}
                  </View>
                )}
              </>
            )}

            <Eyebrow label="Outstanding balance" />
            <View style={s.lg}>
              <View style={[s.lr, s.lrLast, s.lrTotal]}>
                <Text style={s.lrLabel}>Owed across all months today</Text>
                <Text
                  style={[s.lrValue, s.lrTotalValue, { color: d.totalOutstanding > 0 ? C.lac : C.settled }]}
                >
                  {rupees(d.totalOutstanding)}
                </Text>
              </View>
            </View>
            <Text style={[s.hint, { marginTop: 6 }]}>
              This is the tenant's real balance right now, across every month — not just this one payment.
            </Text>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
