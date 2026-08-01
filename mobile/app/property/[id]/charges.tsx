import { useEffect, useState } from "react";
import { View, Text, ScrollView, Pressable } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  api,
  ApiError,
  rupees,
  currentMonth,
  monthLabel,
  type ChargePreview,
  type MonthlyCharge,
} from "../../../src/lib/api";
import { Icon, Field, Btn, Eyebrow, Banner, Loading } from "../../../src/components/ui";
import { MonthFilter } from "../../../src/components/MonthFilter";
import { C, s } from "../../../src/theme";

export default function MonthlyCharges() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const qc = useQueryClient();

  const [month, setMonth] = useState(currentMonth());
  const [water, setWater] = useState("");
  const [cleaning, setCleaning] = useState("");
  const [otherLabel, setOtherLabel] = useState("");
  const [other, setOther] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<number | null>(null);

  // Charges already entered for this month, if any — a 404 just means "none
  // yet", not a real error, so it resolves to null instead of throwing.
  const existingCharge = useQuery({
    queryKey: ["monthly-charge", id, month],
    queryFn: async () => {
      try {
        return await api.get<MonthlyCharge>(`/properties/${id}/monthly-charges/${month}`);
      } catch (e) {
        if (e instanceof ApiError && e.status === 404) return null;
        throw e;
      }
    },
    enabled: !!id,
  });

  // Loads (or clears) the form whenever the selected month's saved charges
  // resolve — otherwise switching months silently carries over whatever was
  // last typed and risks overwriting a different month's real bill with it.
  useEffect(() => {
    if (!existingCharge.isSuccess) return;
    const c = existingCharge.data;
    setWater(c && c.water_bill ? String(c.water_bill) : "");
    setCleaning(c && c.cleaning_bill ? String(c.cleaning_bill) : "");
    setOtherLabel(c?.other_label ?? "");
    setOther(c && c.other_amount ? String(c.other_amount) : "");
    // Re-run only when the month's data actually changes, not on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [existingCharge.data, existingCharge.isSuccess, month]);

  const body = {
    month,
    waterBill: Number(water || 0),
    cleaningBill: Number(cleaning || 0),
    otherLabel: otherLabel.trim() || null,
    otherAmount: Number(other || 0),
  };

  // Live split — refetches as the owner types, so the per-unit figure is
  // always what the generated bills would actually carry.
  const preview = useQuery({
    queryKey: ["charge-preview", id, month, body.waterBill, body.cleaningBill, body.otherAmount],
    queryFn: () => api.post<ChargePreview>(`/properties/${id}/monthly-charges/preview`, body),
    enabled: !!id,
  });

  const generate = useMutation({
    mutationFn: () => api.post<{ result: { billsCreated: number; billsUpdated: number } }>(`/properties/${id}/monthly-charges`, body),
    onSuccess: (res) => {
      void qc.invalidateQueries({ queryKey: ["dashboard"] });
      void qc.invalidateQueries({ queryKey: ["property-tenants", id] });
      setDone(res.result.billsCreated + res.result.billsUpdated);
    },
    onError: (e: Error) => setError(e instanceof ApiError ? e.message : "Couldn't generate those bills."),
  });

  const p = preview.data;
  const occupied = p?.occupiedUnitCount ?? 0;
  const sharedTotal = body.waterBill + body.cleaningBill + body.otherAmount;

  if (done !== null) {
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
          <Text style={s.displayMd}>
            {done} {done === 1 ? "bill" : "bills"} sent
          </Text>
          <Text style={[s.bodyText, { marginTop: 9 }]}>
            Every occupied unit now has a {monthLabel(month)} bill of rent plus their {rupees(p?.waterPerUnit ?? 0)}{" "}
            share.
          </Text>
          <Btn title="Back to property" onPress={() => router.replace(`/property/${id}`)} style={{ marginTop: 22 }} />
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
          onPress={() => (router.canGoBack() ? router.back() : router.replace(`/property/${id}`))}
        >
          <Icon n="back" size={14} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={s.abTitle}>Monthly charges</Text>
          <Text style={s.abSub}>Entered once for the whole building</Text>
        </View>
      </View>

      <ScrollView contentContainerStyle={s.scroll}>
        <View style={{ marginBottom: 16 }}>
          <MonthFilter month={month} onChange={setMonth} />
        </View>

        {existingCharge.data && (
          <View style={{ marginBottom: 14 }}>
            <Banner tone="due" title="Already entered for this month">
              {`Changing these numbers updates the bills already sent for ${monthLabel(month)} — tenants who've paid will see their balance shift to match.`}
            </Banner>
          </View>
        )}

        <Field
          label="Water bill — whole building"
          value={water}
          onChangeText={(t) => setWater(t.replace(/\D/g, ""))}
          placeholder="3600"
          prefix="₹"
          keyboardType="number-pad"
          mono
          autoFocus
        />
        <Field
          label="Cleaning charges"
          value={cleaning}
          onChangeText={(t) => setCleaning(t.replace(/\D/g, ""))}
          placeholder="1600"
          prefix="₹"
          keyboardType="number-pad"
          mono
        />
        <Field label="Other charge — optional" value={otherLabel} onChangeText={setOtherLabel} placeholder="Lift repair" />
        <Field
          label="Other amount"
          value={other}
          onChangeText={(t) => setOther(t.replace(/\D/g, ""))}
          placeholder="0"
          prefix="₹"
          keyboardType="number-pad"
          mono
        />

        <Eyebrow label="The split" />
        {preview.isLoading && <Loading />}

        {p && (
          <>
            <View style={[s.hero, { backgroundColor: C.paper, borderWidth: 1, borderColor: C.line }]}>
              <Text style={[s.heroLabel, { color: C.ink4 }]}>EACH OCCUPIED UNIT PAYS</Text>
              <Text style={[s.heroFig, { color: C.ink }]}>{rupees(p.waterPerUnit)}</Text>
              <Text style={[s.heroSub, { color: C.ink3 }]}>
                {rupees(sharedTotal)} ÷ {occupied} occupied {occupied === 1 ? "unit" : "units"}
              </Text>
            </View>

            {occupied === 0 ? (
              <View style={{ marginTop: 11 }}>
                <Banner tone="due" title="Nothing to bill">
                  No unit was occupied in this month, so there is no one to split these charges across. Add a tenant
                  first.
                </Banner>
              </View>
            ) : (
              <>
                <View style={{ marginTop: 11 }}>
                  <Banner tone="ink" title={`${occupied} ${occupied === 1 ? "unit" : "units"} counted`}>
                    A unit occupied on any day of the month takes a full share — including anyone who moved out
                    part-way through.
                  </Banner>
                </View>

                <View style={[s.lg, { marginTop: 11 }]}>
                  <View style={[s.lr, s.lrHead]}>
                    <Text style={[s.lrLabel, s.lrHeadLabel]}>Unit</Text>
                    <Text style={[s.lrHeadLabel, { width: 74, textAlign: "right" }]}>Rent</Text>
                    <Text style={[s.lrHeadLabel, { width: 60, textAlign: "right" }]}>Total</Text>
                  </View>
                  {p.lines.map((l, i) => (
                    <View key={l.unitId} style={[s.lr, i === p.lines.length - 1 && s.lrLast]}>
                      <Text style={[s.lrLabel, s.mono]} numberOfLines={1}>
                        {l.unitLabel}
                      </Text>
                      <Text style={[s.lrValue, { width: 74, textAlign: "right" }]}>{rupees(l.rentAmount)}</Text>
                      <Text style={[s.lrValue, { width: 60, textAlign: "right" }]}>{rupees(l.total)}</Text>
                    </View>
                  ))}
                  <View style={[s.lr, s.lrTotal, s.lrLast]}>
                    <Text style={s.lrLabel}>
                      {p.lines.length} {p.lines.length === 1 ? "bill" : "bills"}
                    </Text>
                    <Text style={[s.lrValue, s.lrTotalValue]}>{rupees(p.grandTotal)}</Text>
                  </View>
                </View>
              </>
            )}
          </>
        )}

        <Btn
          title={
            generate.isPending
              ? "Generating…"
              : `Generate ${occupied} ${occupied === 1 ? "bill" : "bills"}`
          }
          onPress={() => {
            setError(null);
            generate.mutate();
          }}
          disabled={occupied === 0 || generate.isPending}
          style={{ marginTop: 18 }}
        />
        {error && <Text style={[s.hint, s.hintBad, { textAlign: "center", marginTop: 10 }]}>{error}</Text>}
      </ScrollView>
    </SafeAreaView>
  );
}
