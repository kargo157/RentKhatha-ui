import { useState } from "react";
import { View, Text, ScrollView, Pressable } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api, ApiError, rupees, type TenantDetail } from "../../../src/lib/api";
import { Icon, Field, Btn, Eyebrow, Banner, Loading } from "../../../src/components/ui";
import { C, s } from "../../../src/theme";

interface Deduction {
  label: string;
  amount: string;
}

function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export default function MoveOut() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const qc = useQueryClient();

  const [moveOutDate, setMoveOutDate] = useState(today());
  const [deductions, setDeductions] = useState<Deduction[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [settled, setSettled] = useState<number | null>(null);

  const detail = useQuery({
    queryKey: ["tenant", id],
    queryFn: () => api.get<TenantDetail>(`/tenants/${id}`),
    enabled: !!id,
  });

  const t = detail.data;
  const depositHeld = t?.ledger.depositCollected ?? 0;
  // Unpaid rent is deducted automatically by the backend — surfaced here so
  // the arithmetic on screen matches what actually gets recorded.
  const unpaidRent = Math.max(0, t?.ledger.rentBalance ?? 0);
  const extra = deductions.reduce((sum, d) => sum + Number(d.amount || 0), 0);
  const refundable = Math.max(0, depositHeld - unpaidRent - extra);

  const settle = useMutation({
    mutationFn: () =>
      api.post<{ settlement: { refund_amount: number } }>(`/tenants/${id}/moveout/settle`, {
        moveOutDate,
        deductions: deductions
          .filter((d) => d.label.trim() && Number(d.amount || 0) > 0)
          .map((d) => ({ label: d.label.trim(), amount: Number(d.amount) })),
      }),
    onSuccess: (res) => {
      void qc.invalidateQueries({ queryKey: ["dashboard"] });
      void qc.invalidateQueries({ queryKey: ["property-tenants"] });
      void qc.invalidateQueries({ queryKey: ["tenant", id] });
      setSettled(res.settlement.refund_amount);
    },
    onError: (e: Error) => setError(e instanceof ApiError ? e.message : "Couldn't settle that move-out."),
  });

  const dateValid = /^\d{4}-\d{2}-\d{2}$/.test(moveOutDate);

  if (settled !== null) {
    return (
      <SafeAreaView style={s.screen} edges={["top"]}>
        <View style={s.centerCol}>
          <View
            style={{
              width: 60,
              height: 60,
              borderRadius: 16,
              backgroundColor: C.settledSoft,
              alignItems: "center",
              justifyContent: "center",
              marginBottom: 18,
            }}
          >
            <Icon n="check" size={26} color={C.settled} />
          </View>
          <Text style={s.displayMd}>Move-out settled</Text>
          <Text style={[s.bodyText, { marginTop: 9 }]}>
            {t?.tenancy.name} is archived and the unit is vacant again. Refund due: {rupees(settled)}.
          </Text>
          <Btn title="Back to property" onPress={() => router.replace("/properties")} style={{ marginTop: 22 }} />
          <Btn
            title="View past tenants"
            variant="ghost"
            onPress={() => router.replace("/tenants/archive")}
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
          onPress={() => (router.canGoBack() ? router.back() : router.replace(`/tenants/${id}`))}
        >
          <Icon n="back" size={14} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={s.abTitle}>Move-out</Text>
          {t && <Text style={s.abSub}>{t.tenancy.name}</Text>}
        </View>
      </View>

      <ScrollView contentContainerStyle={s.scroll}>
        {detail.isLoading && <Loading />}

        {t && (
          <>
            <Field
              label="Move-out date"
              value={moveOutDate}
              onChangeText={setMoveOutDate}
              placeholder="2026-08-31"
              maxLength={10}
              mono
              hint={dateValid ? undefined : "Use YYYY-MM-DD"}
              hintBad={!dateValid}
            />

            <Eyebrow label="Deductions" count={deductions.length} />
            <Banner tone="ink" title="Unpaid rent comes off automatically">
              {`${rupees(unpaidRent)} of unpaid rent is already deducted from the deposit. Add rows below for damages, cleaning or utilities.`}
            </Banner>

            <View style={{ marginTop: 12 }}>
              {deductions.map((d, i) => (
                <View key={i} style={{ flexDirection: "row", gap: 8, alignItems: "flex-start" }}>
                  <View style={{ flex: 1 }}>
                    <Field
                      label={`Deduction ${i + 1}`}
                      value={d.label}
                      onChangeText={(v) =>
                        setDeductions((ds) => ds.map((x, j) => (j === i ? { ...x, label: v } : x)))
                      }
                      placeholder="Wall damage"
                    />
                  </View>
                  <View style={{ width: 118 }}>
                    <Field
                      label="Amount"
                      value={d.amount}
                      onChangeText={(v) =>
                        setDeductions((ds) =>
                          ds.map((x, j) => (j === i ? { ...x, amount: v.replace(/\D/g, "") } : x))
                        )
                      }
                      placeholder="3500"
                      prefix="₹"
                      keyboardType="number-pad"
                      mono
                    />
                  </View>
                </View>
              ))}
              <Btn
                title="Add a deduction"
                variant="ghost"
                small
                icon="plus"
                onPress={() => setDeductions((ds) => [...ds, { label: "", amount: "" }])}
              />
            </View>

            <Eyebrow label="Settlement" />
            <View style={s.lg}>
              <View style={s.lr}>
                <Text style={s.lrLabel}>Deposit held</Text>
                <Text style={s.lrValue}>{rupees(depositHeld)}</Text>
              </View>
              <View style={s.lr}>
                <Text style={s.lrLabel}>Unpaid rent</Text>
                <Text style={[s.lrValue, { color: C.lac }]}>− {rupees(unpaidRent)}</Text>
              </View>
              {deductions
                .filter((d) => d.label.trim() && Number(d.amount || 0) > 0)
                .map((d, i) => (
                  <View key={i} style={s.lr}>
                    <Text style={s.lrLabel}>{d.label}</Text>
                    <Text style={[s.lrValue, { color: C.lac }]}>− {rupees(Number(d.amount))}</Text>
                  </View>
                ))}
              <View style={[s.lr, s.lrTotal, s.lrLast]}>
                <Text style={s.lrLabel}>Refund to {t.tenancy.name.split(" ")[0]}</Text>
                <Text style={[s.lrValue, s.lrTotalValue, { color: C.settled }]}>{rupees(refundable)}</Text>
              </View>
            </View>

            <Btn
              title={settle.isPending ? "Settling…" : "Confirm settlement"}
              onPress={() => {
                setError(null);
                settle.mutate();
              }}
              disabled={!dateValid || settle.isPending}
              style={{ marginTop: 18 }}
            />
            <Text style={[s.hint, { textAlign: "center", marginTop: 8 }]}>
              This archives the tenancy and marks the unit vacant. Nothing is deleted.
            </Text>
            {error && <Text style={[s.hint, s.hintBad, { textAlign: "center", marginTop: 8 }]}>{error}</Text>}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
