import { useState } from "react";
import { View, Text, ScrollView, Pressable } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api, ApiError, rupees, type MyTenancy } from "../../src/lib/api";
import { Icon, Field, Btn, Eyebrow, Banner, Loading } from "../../src/components/ui";
import { C, s } from "../../src/theme";

type PayType = "rent" | "deposit";

export default function UploadProof() {
  const router = useRouter();
  const qc = useQueryClient();

  const [amount, setAmount] = useState("");
  const [type, setType] = useState<PayType>("rent");
  const [note, setNote] = useState("");
  const [attached, setAttached] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  const mine = useQuery({
    queryKey: ["my-tenancies"],
    queryFn: () => api.get<MyTenancy[]>("/me/tenancies"),
  });
  const t = mine.data?.[0];

  const submit = useMutation({
    mutationFn: () =>
      api.post(`/tenants/${t!.tenancy.id}/payments/screenshot`, {
        amount: Number(amount),
        type,
        // Stands in for an uploaded image — there's no file storage in this
        // environment, so the reference is a placeholder the owner still sees.
        proofUrl: `upload://proof-${Date.now()}.jpg`,
        note: note.trim() || undefined,
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["my-payments"] });
      void qc.invalidateQueries({ queryKey: ["my-tenancies"] });
      setSent(true);
    },
    onError: (e: Error) => setError(e instanceof ApiError ? e.message : "Couldn't send that proof."),
  });

  const n = Number(amount);
  const valid = attached && Number.isFinite(n) && n > 0 && !!t;

  if (sent) {
    return (
      <SafeAreaView style={s.screen} edges={["top"]}>
        <View style={s.centerCol}>
          <View
            style={{
              width: 60,
              height: 60,
              borderRadius: 16,
              backgroundColor: C.dueSoft,
              alignItems: "center",
              justifyContent: "center",
              marginBottom: 18,
            }}
          >
            <Icon n="info" size={26} color={C.due} />
          </View>
          <Text style={s.displayMd}>Sent for approval</Text>
          <Text style={[s.bodyText, { marginTop: 9 }]}>
            {t?.ownerName ?? "Your owner"} will review your {rupees(n)} {type} proof. Your balance updates once it's
            approved.
          </Text>
          <Btn title="Back to home" onPress={() => router.replace("/tenant")} style={{ marginTop: 22 }} />
          <Btn
            title="See my submissions"
            variant="ghost"
            onPress={() => router.replace("/tenant/submissions")}
            style={{ marginTop: 9 }}
          />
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
          <Text style={s.abTitle}>Send payment proof</Text>
          <Text style={s.abSub}>For UPI, cash or bank transfers</Text>
        </View>
      </View>

      <ScrollView contentContainerStyle={s.scroll}>
        {mine.isLoading && <Loading />}

        {t && (
          <>
            <Eyebrow label="Screenshot" />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Attach screenshot"
              onPress={() => setAttached((a) => !a)}
              style={[
                s.card,
                {
                  alignItems: "center",
                  paddingVertical: 30,
                  borderStyle: attached ? "solid" : "dashed",
                  borderColor: attached ? C.settled : C.line,
                  backgroundColor: attached ? C.settledSoft : C.card,
                },
              ]}
            >
              <Icon n={attached ? "check" : "cam"} size={24} color={attached ? C.settled : C.ink4} />
              <Text
                style={{
                  fontSize: 13,
                  fontWeight: "600",
                  color: attached ? C.settled : C.ink2,
                  marginTop: 8,
                }}
              >
                {attached ? "Screenshot attached" : "Tap to attach a screenshot"}
              </Text>
              <Text style={{ fontSize: 11.5, color: C.ink3, marginTop: 3 }}>
                {attached ? "Tap again to remove" : "Camera or gallery · max 5MB"}
              </Text>
            </Pressable>

            <Eyebrow label="Details" />
            <View style={s.field}>
              <Text style={s.label}>THIS PAYMENT IS FOR</Text>
              <View style={s.seg}>
                {(["rent", "deposit"] as const).map((k) => (
                  <Pressable
                    key={k}
                    accessibilityRole="button"
                    style={[s.segBtn, type === k && s.segBtnOn]}
                    onPress={() => setType(k)}
                  >
                    <Text style={[s.segText, type === k && s.segTextOn]}>{k === "rent" ? "Rent" : "Deposit"}</Text>
                  </Pressable>
                ))}
              </View>
            </View>

            <Field
              label="Amount paid"
              value={amount}
              onChangeText={(t2) => setAmount(t2.replace(/\D/g, ""))}
              placeholder="5000"
              prefix="₹"
              keyboardType="number-pad"
              mono
              hint={
                type === "rent"
                  ? `You currently owe ${rupees(t.ledger.rentBalance)}`
                  : `${rupees(t.ledger.depositRemaining)} of deposit remaining`
              }
            />
            <Field
              label="Note to your owner — optional"
              value={note}
              onChangeText={setNote}
              placeholder="Paid by UPI on 6 Aug"
            />

            <View style={{ marginTop: 4 }}>
              <Banner tone="ink" title="What happens next">
                Your owner checks the screenshot and approves it. Nothing changes on your balance until they do.
              </Banner>
            </View>

            <Btn
              title={submit.isPending ? "Sending…" : "Send for approval"}
              onPress={() => {
                setError(null);
                submit.mutate();
              }}
              disabled={!valid || submit.isPending}
              style={{ marginTop: 16 }}
            />
            {error && <Text style={[s.hint, s.hintBad, { textAlign: "center", marginTop: 10 }]}>{error}</Text>}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
