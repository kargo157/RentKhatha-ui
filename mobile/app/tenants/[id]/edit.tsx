import { useEffect, useState } from "react";
import { View, Text, ScrollView, Pressable } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api, ApiError, rupees, type TenantDetail } from "../../../src/lib/api";
import { Icon, Field, Btn, Eyebrow, Banner, Loading, ErrorState } from "../../../src/components/ui";
import { C, s } from "../../../src/theme";

export default function EditTenant() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const qc = useQueryClient();

  const detail = useQuery({
    queryKey: ["tenant", id],
    queryFn: () => api.get<TenantDetail>(`/tenants/${id}`),
    enabled: !!id,
  });
  const t = detail.data;
  const isOffline = t?.tenancy.is_offline === 1;

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [rent, setRent] = useState("");
  const [deposit, setDeposit] = useState("");
  const [moveIn, setMoveIn] = useState("");
  const [primary, setPrimary] = useState(true);
  const [openingBalance, setOpeningBalance] = useState("0");
  const [openingDeposit, setOpeningDeposit] = useState("0");
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  // Seed the form once the tenancy arrives. Keyed on the row's own id so a
  // background refetch can't stomp on what the owner is part-way through typing.
  useEffect(() => {
    if (!t) return;
    setName(t.tenancy.name);
    setPhone(t.tenancy.phone);
    setRent(String(t.tenancy.rent_amount));
    setDeposit(String(t.tenancy.deposit_target));
    setMoveIn(t.tenancy.move_in_date);
    setPrimary(t.tenancy.is_primary_payer === 1);
    setOpeningBalance(String(t.tenancy.opening_balance));
    setOpeningDeposit(String(t.tenancy.opening_deposit));
  }, [t?.tenancy.id]);

  const save = useMutation({
    mutationFn: () =>
      api.patch<TenantDetail>(`/tenants/${id}`, {
        ...(isOffline ? { name: name.trim(), phone } : {}),
        rentAmount: Number(rent),
        depositTarget: Number(deposit),
        moveInDate: moveIn,
        isPrimaryPayer: primary,
        openingBalance: Number(openingBalance || 0),
        openingDeposit: Number(openingDeposit || 0),
      }),
    onSuccess: () => {
      // The rent figure and payer role feed the dashboard and unit lists too.
      void qc.invalidateQueries({ queryKey: ["tenant", id] });
      void qc.invalidateQueries({ queryKey: ["statement", id] });
      void qc.invalidateQueries({ queryKey: ["dashboard"] });
      void qc.invalidateQueries({ queryKey: ["property-tenants"] });
      void qc.invalidateQueries({ queryKey: ["unit"] });
      setSaved(true);
    },
    onError: (e: Error) =>
      setError(e instanceof ApiError ? e.message : "Couldn't save those changes."),
  });

  const dateValid = /^\d{4}-\d{2}-\d{2}$/.test(moveIn);
  const phoneValid = /^[6-9]\d{9}$/.test(phone);
  const rentValid = rent !== "" && Number.isFinite(Number(rent));
  const depositValid = deposit !== "" && Number.isFinite(Number(deposit));

  // Bills/payments recorded since move-in sit on top of the opening figures,
  // so isolate them to show where each ledger lands after an edit.
  const billedMinusPaid = (t?.ledger.rentBalance ?? 0) - (t?.tenancy.opening_balance ?? 0);
  const depositPaid = (t?.ledger.depositCollected ?? 0) - (t?.tenancy.opening_deposit ?? 0);
  const nextRentBalance = Number(openingBalance || 0) + billedMinusPaid;
  const nextDepositCollected = Number(openingDeposit || 0) + depositPaid;
  const depositOverTarget = nextDepositCollected > Number(deposit || 0);

  const valid =
    dateValid &&
    rentValid &&
    depositValid &&
    !depositOverTarget &&
    (!isOffline || (name.trim().length > 0 && phoneValid));

  if (saved) {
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
          <Text style={s.displayMd}>Details updated</Text>
          <Text style={[s.bodyText, { marginTop: 9 }]}>
            The new terms apply from the next bill you raise. Bills already raised keep the
            amounts they were issued with.
          </Text>
          <Btn
            title="Back to tenant"
            onPress={() => router.replace(`/tenants/${id}`)}
            style={{ marginTop: 22 }}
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
          <Text style={s.abTitle}>Edit details</Text>
          <Text style={s.abSub}>
            {t?.tenancy.name} · {t?.unit?.label ? `Unit ${t.unit.label}` : ""}
          </Text>
        </View>
      </View>

      <ScrollView contentContainerStyle={s.scroll}>
        {detail.isLoading && <Loading />}
        {detail.error && (
          <ErrorState message={(detail.error as Error).message} onRetry={() => void detail.refetch()} />
        )}

        {t && (
          <>
            <Eyebrow label="Who" />
            {isOffline ? (
              <>
                <Field label="Full name" value={name} onChangeText={setName} placeholder="Ramesh Reddy" />
                <Field
                  label="Mobile number"
                  value={phone}
                  onChangeText={(v) => setPhone(v.replace(/\D/g, ""))}
                  placeholder="98450 41127"
                  prefix="+91"
                  keyboardType="phone-pad"
                  maxLength={10}
                  mono
                  hint={phone && !phoneValid ? "Enter a 10-digit mobile number." : undefined}
                  hintBad={!!phone && !phoneValid}
                />
              </>
            ) : (
              <View style={{ marginBottom: 14 }}>
                <View style={s.lg}>
                  <View style={s.lr}>
                    <Text style={s.lrLabel}>Name</Text>
                    <Text style={s.lrValue}>{t.tenancy.name}</Text>
                  </View>
                  <View style={[s.lr, s.lrLast]}>
                    <Text style={s.lrLabel}>Phone</Text>
                    <Text style={[s.lrValue, s.mono]}>+91 {t.tenancy.phone}</Text>
                  </View>
                </View>
                <Text style={[s.hint, { marginTop: 6 }]}>
                  This tenant uses the app, so their name and phone come from their own account.
                </Text>
              </View>
            )}

            <Eyebrow label="Terms" />
            <Field
              label="Monthly rent"
              value={rent}
              onChangeText={(v) => {
                setRent(v.replace(/\D/g, ""));
                setError(null);
              }}
              placeholder="10000"
              prefix="₹"
              keyboardType="number-pad"
              mono
            />
            <Field
              label="Deposit agreed"
              value={deposit}
              onChangeText={(v) => {
                setDeposit(v.replace(/\D/g, ""));
                setError(null);
              }}
              placeholder="50000"
              prefix="₹"
              keyboardType="number-pad"
              mono
              hint={`${rupees(t.ledger.depositCollected)} already collected — the target can't go below that.`}
            />
            <Field
              label="Move-in date"
              value={moveIn}
              onChangeText={(v) => {
                setMoveIn(v);
                setError(null);
              }}
              placeholder="2026-08-01"
              mono
              hint={moveIn && !dateValid ? "Use YYYY-MM-DD." : "Format: YYYY-MM-DD"}
              hintBad={!!moveIn && !dateValid}
            />

            <View style={s.field}>
              <Text style={s.label}>BILLING ROLE</Text>
              <View style={s.seg}>
                {(
                  [
                    { k: true, label: "Primary payer" },
                    { k: false, label: "Roommate" },
                  ] as const
                ).map((opt) => (
                  <Pressable
                    key={String(opt.k)}
                    accessibilityRole="button"
                    style={[s.segBtn, primary === opt.k && s.segBtnOn]}
                    onPress={() => {
                      setPrimary(opt.k);
                      setError(null);
                    }}
                  >
                    <Text style={[s.segText, primary === opt.k && s.segTextOn]}>{opt.label}</Text>
                  </Pressable>
                ))}
              </View>
              <Text style={s.hint}>
                Only the primary payer is billed for the unit's monthly charges.
              </Text>
            </View>

            <Eyebrow label="Opening figures" />
            <Text style={[s.hint, { marginTop: -4, marginBottom: 10 }]}>
              Where the ledger started on day one. Correct these if they were entered wrong —
              recorded bills and payments are added on top and aren't touched.
            </Text>
            <Field
              label="Rent outstanding at move-in"
              value={openingBalance}
              onChangeText={(v) => {
                setOpeningBalance(v.replace(/\D/g, ""));
                setError(null);
              }}
              placeholder="0"
              prefix="₹"
              keyboardType="number-pad"
              mono
            />
            <Field
              label="Deposit already in hand at move-in"
              value={openingDeposit}
              onChangeText={(v) => {
                setOpeningDeposit(v.replace(/\D/g, ""));
                setError(null);
              }}
              placeholder="0"
              prefix="₹"
              keyboardType="number-pad"
              mono
              hint={
                depositPaid > 0
                  ? `${rupees(depositPaid)} of recorded payments sits on top of this.`
                  : undefined
              }
            />

            {/* These figures shift the whole ledger, so show where it lands. */}
            <View style={[s.lg, { marginBottom: 14 }]}>
              <View style={s.lr}>
                <Text style={s.lrLabel}>Rent outstanding becomes</Text>
                <Text style={[s.lrValue, { color: nextRentBalance > 0 ? C.lac : C.settled }]}>
                  {rupees(Math.max(0, nextRentBalance))}
                </Text>
              </View>
              <View style={[s.lr, s.lrLast]}>
                <Text style={s.lrLabel}>Deposit collected becomes</Text>
                <Text style={[s.lrValue, { color: depositOverTarget ? C.lac : C.ink }]}>
                  {rupees(nextDepositCollected)} of {rupees(Number(deposit || 0))}
                </Text>
              </View>
            </View>

            <View style={{ marginTop: 4, marginBottom: 12 }}>
              <Banner tone="ink" title="Applies going forward">
                Changing rent or the deposit target affects bills you raise from now on. Bills
                already issued keep their original amounts.
              </Banner>
            </View>

            {error && (
              <Text style={[s.hint, s.hintBad, { textAlign: "center", marginBottom: 10 }]}>{error}</Text>
            )}

            <Btn
              title={save.isPending ? "Saving…" : "Save changes"}
              tone="ok"
              disabled={!valid || save.isPending}
              onPress={() => {
                setError(null);
                save.mutate();
              }}
            />
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
