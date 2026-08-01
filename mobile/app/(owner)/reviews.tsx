import { useState } from "react";
import { View, Text, ScrollView } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api, ApiError, rupees, initials, type ReviewItem } from "../../src/lib/api";
import { Btn, Field, Loading, ErrorState, Empty, pullToRefresh } from "../../src/components/ui";
import { C, s } from "../../src/theme";

export default function Reviews() {
  const qc = useQueryClient();
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [actionError, setActionError] = useState<string | null>(null);

  const { data, isLoading, error, refetch, isRefetching } = useQuery({
    queryKey: ["reviews"],
    queryFn: () => api.get<ReviewItem[]>("/reviews"),
  });

  function invalidate() {
    void qc.invalidateQueries({ queryKey: ["reviews"] });
    void qc.invalidateQueries({ queryKey: ["dashboard"] });
  }
  function onActionError(e: Error) {
    setActionError(e instanceof ApiError ? e.message : "That didn't go through — try again.");
  }

  // Tracked per-payment (via .variables, the id/args passed to .mutate) so
  // approving one item doesn't grey out every other item's buttons too.
  const approve = useMutation({
    mutationFn: (pid: string) => api.post(`/payments/${pid}/approve`, {}),
    onSuccess: invalidate,
    onError: onActionError,
  });
  const reject = useMutation({
    mutationFn: ({ pid, reason }: { pid: string; reason: string }) => api.post(`/payments/${pid}/reject`, { reason }),
    onSuccess: invalidate,
    onError: onActionError,
  });

  return (
    <SafeAreaView style={s.screen} edges={["top"]}>
      <View style={s.ab}>
        <View style={{ flex: 1 }}>
          <Text style={s.abTitle}>Review</Text>
          <Text style={s.abSub}>{data?.length ?? 0} waiting</Text>
        </View>
      </View>
      <ScrollView
        contentContainerStyle={s.scroll}
        refreshControl={pullToRefresh({ refetch, isRefetching })}
      >
        {isLoading && <Loading />}
        {error && <ErrorState message={(error as Error).message} onRetry={() => void refetch()} />}
        {actionError && (
          <Text style={[s.hint, s.hintBad, { textAlign: "center", marginBottom: 10 }]}>{actionError}</Text>
        )}
        {data?.length === 0 && (
          <Empty icon="checkc" title="Nothing to review" body="Payment proofs your tenants submit will appear here for approval." />
        )}

        {data?.map((p, i) => {
          const reason = reasons[p.id] ?? "";
          // Scoped to this specific payment — approving one item must not
          // grey out the buttons on every other pending item in the list.
          const approvingThis = approve.isPending && approve.variables === p.id;
          const rejectingThis = reject.isPending && reject.variables?.pid === p.id;
          const busyThis = approvingThis || rejectingThis;
          return (
            <View key={p.id} style={[s.card, i > 0 && s.gap]}>
              <View style={{ flexDirection: "row", gap: 11, alignItems: "flex-start" }}>
                <View style={[s.av, { backgroundColor: C.dueSoft }]}>
                  <Text style={[s.avText, { color: C.due }]}>{initials(p.tenantName ?? "?")}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" }}>
                    <Text style={{ fontSize: 14, fontWeight: "700", color: C.ink }}>{p.tenantName}</Text>
                    <Text style={[s.amt, { fontSize: 15 }]}>{rupees(p.amount)}</Text>
                  </View>
                  <Text style={{ fontSize: 11.5, color: C.ink3, marginTop: 2 }}>
                    Unit {p.unitLabel} · {p.type} ·{" "}
                    {new Date(p.created_at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}
                  </Text>
                  {p.note && <Text style={{ fontSize: 12, color: C.ink2, marginTop: 6 }}>"{p.note}"</Text>}
                </View>
              </View>

              <View style={{ marginTop: 11 }}>
                <Field
                  label="Rejection reason (only if rejecting)"
                  value={reason}
                  onChangeText={(t) => setReasons({ ...reasons, [p.id]: t })}
                  placeholder="Screenshot doesn't match the amount"
                />
              </View>

              <View style={s.btnRow}>
                <Btn
                  title={rejectingThis ? "Rejecting…" : "Reject"}
                  icon="x"
                  variant="ghost"
                  disabled={!reason.trim() || busyThis}
                  onPress={() => {
                    setActionError(null);
                    reject.mutate({ pid: p.id, reason: reason.trim() });
                  }}
                  style={{ flex: 1, borderColor: C.lacLine }}
                />
                <Btn
                  title={approvingThis ? "Approving…" : "Approve"}
                  icon="check"
                  tone="ok"
                  disabled={busyThis}
                  onPress={() => {
                    setActionError(null);
                    approve.mutate(p.id);
                  }}
                  style={{ flex: 1.4 }}
                />
              </View>
            </View>
          );
        })}
      </ScrollView>
    </SafeAreaView>
  );
}
