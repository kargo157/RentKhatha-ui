import { View, Text, ScrollView } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api, ApiError, rupees } from "../../src/lib/api";
import { useMe } from "../../src/lib/auth";
import { Icon, Btn, Eyebrow, Loading, Banner } from "../../src/components/ui";
import { C, s } from "../../src/theme";

interface InvitePreview {
  status: "pending";
  terms: { name: string; rentAmount: number; depositTarget: number; moveInDate: string; expiresAt: string };
  unit: { label: string } | null;
  property: { name: string; city: string } | null;
  ownerName: string | null;
}

export default function AcceptInvite() {
  const { token } = useLocalSearchParams<{ token: string }>();
  const router = useRouter();
  const qc = useQueryClient();
  const me = useMe();

  // Public endpoint — the terms are visible before signing in, which is the
  // whole point of the landing page.
  const invite = useQuery({
    queryKey: ["invite", token],
    queryFn: () => api.get<InvitePreview>(`/invites/${token}`),
    enabled: !!token,
    retry: false,
  });

  const accept = useMutation({
    mutationFn: () => api.post(`/invites/${token}/accept`),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["my-tenancies"] });
      router.replace("/tenant");
    },
  });

  const err = invite.error as ApiError | undefined;
  const d = invite.data;

  return (
    <SafeAreaView style={s.screen} edges={["top", "bottom"]}>
      <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: "center", paddingHorizontal: 22 }}>
        {invite.isLoading && <Loading />}

        {err && (
          <View style={{ alignItems: "center" }}>
            <View
              style={{
                width: 60,
                height: 60,
                borderRadius: 16,
                backgroundColor: C.lacSoft,
                alignItems: "center",
                justifyContent: "center",
                marginBottom: 18,
              }}
            >
              <Icon n="alert" size={26} color={C.lac} />
            </View>
            <Text style={[s.displayMd, { textAlign: "center" }]}>This invite won't open</Text>
            <Text style={[s.bodyText, { marginTop: 9, textAlign: "center" }]}>{err.message}</Text>
            <Text style={[s.hint, { marginTop: 10, textAlign: "center" }]}>
              Ask your owner to send a fresh link — they can do that from their Invites screen.
            </Text>
            <Btn title="Go to sign in" onPress={() => router.replace("/login")} style={{ marginTop: 22 }} />
          </View>
        )}

        {d && (
          <>
            <Text style={s.displayLg}>You've been invited</Text>
            <Text style={[s.bodyText, { marginTop: 9, marginBottom: 20 }]}>
              {d.ownerName ?? "Your owner"} has set up {d.unit ? `Unit ${d.unit.label}` : "a unit"}
              {d.property ? ` at ${d.property.name}` : ""} for you.
            </Text>

            <Eyebrow label="Your terms" />
            <View style={s.lg}>
              <View style={s.lr}>
                <Text style={s.lrLabel}>Name</Text>
                <Text style={[s.lrValue, { fontFamily: undefined }]}>{d.terms.name}</Text>
              </View>
              {d.property && (
                <View style={s.lr}>
                  <Text style={s.lrLabel}>Property</Text>
                  <Text style={[s.lrValue, { fontFamily: undefined }]}>
                    {d.property.name}, {d.property.city}
                  </Text>
                </View>
              )}
              {d.unit && (
                <View style={s.lr}>
                  <Text style={s.lrLabel}>Unit</Text>
                  <Text style={s.lrValue}>{d.unit.label}</Text>
                </View>
              )}
              <View style={s.lr}>
                <Text style={s.lrLabel}>Monthly rent</Text>
                <Text style={s.lrValue}>{rupees(d.terms.rentAmount)}</Text>
              </View>
              <View style={s.lr}>
                <Text style={s.lrLabel}>Security deposit</Text>
                <Text style={s.lrValue}>{rupees(d.terms.depositTarget)}</Text>
              </View>
              <View style={[s.lr, s.lrLast]}>
                <Text style={s.lrLabel}>Move-in date</Text>
                <Text style={s.lrValue}>{d.terms.moveInDate}</Text>
              </View>
            </View>

            <Text style={[s.hint, { marginTop: 8 }]}>
              Expires {new Date(d.terms.expiresAt).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}
            </Text>

            {!me.data ? (
              <>
                <View style={{ marginTop: 16 }}>
                  <Banner tone="ink" title="Sign in first">
                    Sign in with the mobile number your owner used, then this invite will be waiting for you.
                  </Banner>
                </View>
                <Btn title="Sign in to accept" onPress={() => router.push("/login")} style={{ marginTop: 14 }} />
              </>
            ) : me.data.role !== "tenant" ? (
              <View style={{ marginTop: 16 }}>
                <Banner tone="lac" title="You're signed in as an owner">
                  Invites can only be accepted by a tenant account. Sign out and sign in with the invited number.
                </Banner>
              </View>
            ) : (
              <>
                <Btn
                  title={accept.isPending ? "Accepting…" : "Accept and move in"}
                  onPress={() => accept.mutate()}
                  disabled={accept.isPending}
                  style={{ marginTop: 18 }}
                />
                {accept.error && (
                  <Text style={[s.hint, s.hintBad, { textAlign: "center", marginTop: 10 }]}>
                    {(accept.error as Error).message}
                  </Text>
                )}
              </>
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
