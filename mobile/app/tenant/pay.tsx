import { useState } from "react";
import { View, Text, ScrollView, Pressable } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter, useLocalSearchParams } from "expo-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api, ApiError, rupees, type MyTenancy } from "../../src/lib/api";
import { Icon, Field, Btn, Eyebrow, Banner, Loading } from "../../src/components/ui";
import { C, s } from "../../src/theme";

type PayType = "rent" | "deposit";
type Result = { ok: true; amount: number } | { ok: false; message: string };

export default function PayNow() {
  const router = useRouter();
  const qc = useQueryClient();

  // Home and the deposit screen link straight to one or the other, so the
  // segment starts on whatever the tenant actually tapped.
  const { type: typeParam } = useLocalSearchParams<{ type?: string }>();

  const mine = useQuery({
    queryKey: ["my-tenancies"],
    queryFn: () => api.get<MyTenancy[]>("/me/tenancies"),
  });
  const t = mine.data?.[0];

  const [type, setType] = useState<PayType>(typeParam === "deposit" ? "deposit" : "rent");
  const [amount, setAmount] = useState("");
  const [result, setResult] = useState<Result | null>(null);

  const outstanding = type === "rent" ? (t?.ledger.rentBalance ?? 0) : (t?.ledger.depositRemaining ?? 0);

  const pay = useMutation({
    mutationFn: () =>
      api.post(`/tenants/${t!.tenancy.id}/payments/razorpay/mock`, { amount: Number(amount), type }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["my-payments"] });
      void qc.invalidateQueries({ queryKey: ["my-tenancies"] });
      void qc.invalidateQueries({ queryKey: ["my-bills"] });
      setResult({ ok: true, amount: Number(amount) });
    },
    onError: (e: Error) =>
      setResult({ ok: false, message: e instanceof ApiError ? e.message : "That payment didn't go through." }),
  });

  const n = Number(amount);
  const valid = Number.isFinite(n) && n > 0 && !!t;

  // C4 — payment result, success and failure variants.
  if (result) {
    return (
      <SafeAreaView style={s.screen} edges={["top"]}>
        <View style={s.centerCol}>
          <View
            style={{
              width: 60,
              height: 60,
              borderRadius: 16,
              backgroundColor: result.ok ? C.settledSoft : C.lacSoft,
              alignItems: "center",
              justifyContent: "center",
              marginBottom: 18,
            }}
          >
            <Icon n={result.ok ? "check" : "alert"} size={26} color={result.ok ? C.settled : C.lac} />
          </View>

          {result.ok ? (
            <>
              <Text style={s.displayMd}>{rupees(result.amount)} paid</Text>
              <Text style={[s.bodyText, { marginTop: 9 }]}>
                Your {type} payment went through and your balance is already updated.
              </Text>
              <Btn title="Back to home" onPress={() => router.replace("/tenant")} style={{ marginTop: 22 }} />
            </>
          ) : (
            <>
              <Text style={s.displayMd}>Payment failed</Text>
              <Text style={[s.bodyText, { marginTop: 9 }]}>{result.message}</Text>
              <Text style={[s.hint, { marginTop: 10 }]}>
                No money has left your account. You can try again or send a proof instead.
              </Text>
              <Btn title="Try again" onPress={() => setResult(null)} style={{ marginTop: 22 }} />
              <Btn
                title="Send a proof instead"
                variant="ghost"
                onPress={() => router.replace("/tenant/upload-proof")}
                style={{ marginTop: 9 }}
              />
            </>
          )}
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={s.screen} edges={["top"]}>
      <View style={[s.ab, s.abRule]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back"
          style={[s.iconBtn, s.backBtn]}
          onPress={() => (router.canGoBack() ? router.back() : router.replace("/tenant"))}
        >
          <Icon n="back" size={14} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={s.abTitle}>{type === "deposit" ? "Pay deposit" : "Pay rent"}</Text>
          {t?.property && <Text style={s.abSub}>{t.property.name} · Unit {t.unit?.label}</Text>}
        </View>
      </View>

      <ScrollView contentContainerStyle={s.scroll}>
        {mine.isLoading && <Loading />}

        {t && (
          <>
            <View style={s.field}>
              <Text style={s.label}>PAYING TOWARDS</Text>
              <View style={s.seg}>
                {(["rent", "deposit"] as const).map((k) => (
                  <Pressable
                    key={k}
                    accessibilityRole="button"
                    style={[s.segBtn, type === k && s.segBtnOn]}
                    onPress={() => {
                      setType(k);
                      setAmount("");
                    }}
                  >
                    <Text style={[s.segText, type === k && s.segTextOn]}>{k === "rent" ? "Rent" : "Deposit"}</Text>
                  </Pressable>
                ))}
              </View>
            </View>

            <Field
              label="Amount"
              value={amount}
              onChangeText={(v) => setAmount(v.replace(/\D/g, ""))}
              placeholder={String(outstanding || 5000)}
              prefix="₹"
              keyboardType="number-pad"
              mono
              autoFocus
              hint={`${rupees(outstanding)} outstanding — pay it all or part of it.`}
            />
            <Btn
              title={`Use full ${rupees(outstanding)}`}
              variant="ghost"
              small
              onPress={() => setAmount(String(outstanding))}
              disabled={outstanding <= 0}
              style={{ marginTop: -2, marginBottom: 6 }}
            />

            {valid && (
              <View style={s.lg}>
                <View style={s.lr}>
                  <Text style={s.lrLabel}>Outstanding now</Text>
                  <Text style={s.lrValue}>{rupees(outstanding)}</Text>
                </View>
                <View style={s.lr}>
                  <Text style={s.lrLabel}>This payment</Text>
                  <Text style={[s.lrValue, { color: C.settled }]}>− {rupees(n)}</Text>
                </View>
                <View style={[s.lr, s.lrTotal, s.lrLast]}>
                  <Text style={s.lrLabel}>Balance after</Text>
                  <Text
                    style={[
                      s.lrValue,
                      s.lrTotalValue,
                      { color: outstanding - n > 0 ? C.lac : C.settled },
                    ]}
                  >
                    {rupees(Math.max(0, outstanding - n))}
                  </Text>
                </View>
              </View>
            )}

            <View style={{ marginTop: 12 }}>
              <Banner tone="due" title="Mock gateway">
                There's no live Razorpay connection in this environment, so this completes instantly without charging
                anything.
              </Banner>
            </View>

            <Btn
              title={pay.isPending ? "Processing…" : valid ? `Pay ${rupees(n)}` : "Pay"}
              tone="lac"
              onPress={() => pay.mutate()}
              disabled={!valid || pay.isPending}
              style={{ marginTop: 16 }}
            />
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
