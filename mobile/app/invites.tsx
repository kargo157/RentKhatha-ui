import { useState } from "react";
import { View, Text, ScrollView, Pressable } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api, ApiError, rupees, type Invite } from "../src/lib/api";
import { useMe } from "../src/lib/auth";
import { Icon, Btn, Chip, Eyebrow, Loading, ErrorState, Empty, pullToRefresh } from "../src/components/ui";
import { C, s } from "../src/theme";

function daysLeft(iso: string): number {
  return Math.ceil((new Date(iso).getTime() - Date.now()) / 86_400_000);
}

export default function PendingInvites() {
  const router = useRouter();
  const qc = useQueryClient();
  const [revokeError, setRevokeError] = useState<string | null>(null);
  const me = useMe();

  const invites = useQuery({
    queryKey: ["invites", me.data?.role],
    queryFn: () => {
      if (me.data?.role === "tenant") {
        return api.get<Invite[]>("/pending-invites");
      }
      return api.get<Invite[]>("/invites");
    },
    enabled: me.isSuccess,
  });

  const revoke = useMutation({
    mutationFn: (token: string) => api.post(`/invites/${token}/revoke`),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["invites"] }),
    onError: (e: Error) => setRevokeError(e instanceof ApiError ? e.message : "Couldn't revoke that invite."),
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
          <Text style={s.abTitle}>
            {me.data?.role === "tenant" ? "Invitations" : "Pending invites"}
          </Text>
          <Text style={s.abSub}>
            {me.data?.role === "tenant"
              ? `${invites.data?.length ?? 0} waiting for you`
              : `${invites.data?.length ?? 0} waiting to be accepted`}
          </Text>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={s.scroll}
        refreshControl={pullToRefresh(invites)}
      >
        {invites.isLoading && <Loading />}
        {invites.error && (
          <ErrorState message={(invites.error as Error).message} onRetry={() => void invites.refetch()} />
        )}
        {revokeError && (
          <Text style={[s.hint, s.hintBad, { textAlign: "center", marginBottom: 10 }]}>{revokeError}</Text>
        )}

        {invites.data?.length === 0 && (
          <Empty
            icon="link"
            title="No pending invites"
            body={
              me.data?.role === "tenant"
                ? "Invites sent to you appear here until you accept them or they expire."
                : "Invites you send appear here until the tenant accepts them or they expire."
            }
          />
        )}

        {(invites.data ?? []).map((inv) => {
          const left = daysLeft(inv.expires_at);
          const expired = inv.expired || left <= 0;
          // Scoped to this invite so revoking one doesn't disable every
          // other card's Revoke button while the request is in flight.
          const revokingThis = revoke.isPending && revoke.variables === inv.token;
          return (
            <View key={inv.id} style={[s.card, s.gap]}>
              <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 11 }}>
                <View style={[s.av, { backgroundColor: expired ? C.lacSoft : C.paper2 }]}>
                  <Icon n="link" size={14} color={expired ? C.lac : C.ink2} />
                </View>
                <View style={s.tx}>
                  <Text style={s.txTitle}>{inv.name}</Text>
                  <Text style={[s.txSub, s.mono]}>
                    +91 {inv.phone} · Unit {inv.unitLabel ?? "—"}
                  </Text>
                </View>
                <Chip kind={expired ? "over" : "due"}>{expired ? "Expired" : `${left}d left`}</Chip>
              </View>

              <View style={[s.lg, { marginTop: 11 }]}>
                <View style={s.lr}>
                  <Text style={s.lrLabel}>Rent</Text>
                  <Text style={s.lrValue}>{rupees(inv.rent_amount)}</Text>
                </View>
                <View style={[s.lr, s.lrLast]}>
                  <Text style={s.lrLabel}>Invite code</Text>
                  <Text style={s.lrValue}>{inv.token}</Text>
                </View>
              </View>

              <View style={s.btnRow}>
                {me.data?.role === "tenant" ? (
                  <Btn
                    title="Accept"
                    variant="ghost"
                    small
                    onPress={() => router.push(`/invite/${inv.token}`)}
                    style={{ flex: 1 }}
                  />
                ) : (
                  <>
                    <Btn
                      title="Open link"
                      variant="ghost"
                      small
                      onPress={() => router.push(`/invite/${inv.token}`)}
                      style={{ flex: 1 }}
                    />
                    <Btn
                      title={revokingThis ? "Revoking…" : "Revoke"}
                      variant="ghost"
                      small
                      onPress={() => {
                        setRevokeError(null);
                        revoke.mutate(inv.token);
                      }}
                      disabled={revokingThis}
                      style={{ flex: 1 }}
                    />
                  </>
                )}
              </View>
            </View>
          );
        })}
      </ScrollView>
    </SafeAreaView>
  );
}
