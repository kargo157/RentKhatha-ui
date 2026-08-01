import { useState } from "react";
import { View, Text, ScrollView, Pressable } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api, rupees, type TenantDetail, type Payment, type Statement } from "../../../src/lib/api";
import { StatementView } from "../../../src/components/Statement";
import { Icon, Btn, Field, Eyebrow, Loading, ErrorState, pullToRefresh } from "../../../src/components/ui";
import { C, s } from "../../../src/theme";

type Tab = "months" | "all";
type Collecting = "rent" | "deposit" | null;

export default function TenantLedger() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const qc = useQueryClient();

  // Rent and deposit are different transactions, so only one collection form
  // is open at a time and it already knows which ledger it's paying into.
  const [collecting, setCollecting] = useState<Collecting>(null);
  const [amount, setAmount] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("months");
  const [showDetails, setShowDetails] = useState(false);
  const [showDepositDetail, setShowDepositDetail] = useState(false);

  const detail = useQuery({
    queryKey: ["tenant", id],
    queryFn: () => api.get<TenantDetail>(`/tenants/${id}`),
    enabled: !!id,
  });
  const payments = useQuery({
    queryKey: ["tenant-payments", id],
    queryFn: () => api.get<Payment[]>(`/tenants/${id}/payments`),
    enabled: !!id,
  });
  const statement = useQuery({
    queryKey: ["statement", id],
    queryFn: () => api.get<Statement>(`/tenants/${id}/statement`),
    enabled: !!id,
  });

  const record = useMutation({
    mutationFn: (body: { amount: number; type: string }) => api.post(`/tenants/${id}/payments/manual`, body),
    onSuccess: () => {
      setAmount("");
      setCollecting(null);
      setMsg("Payment recorded.");
      void qc.invalidateQueries({ queryKey: ["tenant", id] });
      void qc.invalidateQueries({ queryKey: ["tenant-payments", id] });
      void qc.invalidateQueries({ queryKey: ["statement", id] });
      void qc.invalidateQueries({ queryKey: ["dashboard"] });
    },
    onError: (e: Error) => setMsg(e.message),
  });

  const t = detail.data;
  const n = Number(amount);
  const valid = Number.isFinite(n) && n > 0;

  const rentDue = Math.max(0, t?.ledger.rentBalance ?? 0);
  const depositRemaining = t?.ledger.depositRemaining ?? 0;
  const depositDone = !!t && depositRemaining <= 0 && t.ledger.depositTarget > 0;
  const noDeposit = !!t && t.ledger.depositTarget === 0;
  const depositPct =
    t && t.ledger.depositTarget > 0 ? Math.min(100, (t.ledger.depositCollected / t.ledger.depositTarget) * 100) : 0;

  function openCollect(kind: Exclude<Collecting, null>, prefill: number) {
    setCollecting(kind);
    setAmount(prefill > 0 ? String(prefill) : "");
    setMsg(null);
  }

  // One form, rendered inside whichever card asked for it.
  function collectForm(kind: Exclude<Collecting, null>, outstanding: number) {
    return (
      <View style={{ marginTop: 12 }}>
        <Field
          label={kind === "rent" ? "Rent received" : "Deposit received"}
          value={amount}
          onChangeText={(v) => {
            setAmount(v.replace(/\D/g, ""));
            setMsg(null);
          }}
          placeholder={String(outstanding || 5000)}
          prefix="₹"
          keyboardType="number-pad"
          mono
          autoFocus
          hint={msg ?? (outstanding > 0 ? `${rupees(outstanding)} outstanding` : undefined)}
          hintBad={record.isError}
        />
        <View style={s.btnRow}>
          <Btn
            title="Cancel"
            variant="ghost"
            small
            onPress={() => {
              setCollecting(null);
              setAmount("");
              setMsg(null);
            }}
            style={{ flex: 1 }}
          />
          <Btn
            title={record.isPending ? "Recording…" : `Record ${valid ? rupees(n) : ""}`.trim()}
            tone="ok"
            small
            disabled={!valid || record.isPending}
            onPress={() => record.mutate({ amount: n, type: kind })}
            style={{ flex: 1.4 }}
          />
        </View>
      </View>
    );
  }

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
          <Text style={s.abTitle}>{t?.tenancy.name ?? "Tenant"}</Text>
          <Text style={s.abSub}>
            {t?.property?.name} · {t?.unit?.label}
          </Text>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={s.scroll}
        refreshControl={pullToRefresh(detail, payments, statement)}
      >
        {detail.isLoading && <Loading />}
        {detail.error && <ErrorState message={(detail.error as Error).message} onRetry={() => void detail.refetch()} />}

        {t && (
          <>
            {/* Rent is the recurring job, so it leads and owns the hero. */}
            <View style={[s.hero, { backgroundColor: rentDue > 0 ? C.lac : C.settled }]}>
              <View style={[s.heroStripe, { backgroundColor: "rgba(255,255,255,0.5)" }]} />
              <Text style={s.heroLabel}>{rentDue > 0 ? "RENT OUTSTANDING" : "RENT SETTLED"}</Text>
              <Text style={s.heroFig}>{rupees(rentDue)}</Text>
              {t.tenancy.is_offline === 1 ? (
                <Text style={s.heroSub}>Not on the app — you record their payments</Text>
              ) : (
                !!statement.data?.credit && (
                  <Text style={s.heroSub}>{rupees(statement.data.credit)} paid in credit, carried forward</Text>
                )
              )}
            </View>

            {collecting === "rent" ? (
              <View style={[s.card, { marginTop: 12 }]}>
                <Text style={s.label}>COLLECT RENT</Text>
                {collectForm("rent", rentDue)}
              </View>
            ) : (
              <Btn
                title={rentDue > 0 ? `Collect rent · ${rupees(rentDue)}` : "Record a rent payment"}
                tone={rentDue > 0 ? "lac" : undefined}
                variant={rentDue > 0 ? "solid" : "ghost"}
                icon="wallet"
                onPress={() => openCollect("rent", rentDue)}
                style={{ marginTop: 12 }}
              />
            )}

            {/* Deposit is a move-in job. Once it's fully in, it collapses to a
                single line so it stops competing with the rent workflow. */}
            {!noDeposit && depositDone && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Security deposit details"
                onPress={() => setShowDepositDetail((v) => !v)}
                style={({ pressed }) => [s.card, { marginTop: 12 }, pressed && { opacity: 0.7 }]}
              >
                <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                  <View style={[s.av, { backgroundColor: C.settledSoft }]}>
                    <Icon n="check" size={14} color={C.settled} />
                  </View>
                  <View style={s.tx}>
                    <Text style={s.txTitle}>Deposit settled</Text>
                    <Text style={s.txSub}>{rupees(t.ledger.depositCollected)} held</Text>
                  </View>
                  <Icon n="chev" size={14} color={C.ink4} />
                </View>

                {showDepositDetail && (
                  <View style={[s.lg, { marginTop: 12 }]}>
                    <View style={s.lr}>
                      <Text style={s.lrLabel}>Agreed</Text>
                      <Text style={s.lrValue}>{rupees(t.ledger.depositTarget)}</Text>
                    </View>
                    <View style={[s.lr, s.lrLast]}>
                      <Text style={s.lrLabel}>Held</Text>
                      <Text style={s.lrValue}>{rupees(t.ledger.depositCollected)}</Text>
                    </View>
                  </View>
                )}
              </Pressable>
            )}

            {!noDeposit && !depositDone && (
              <>
                <Eyebrow label="Security deposit" />
                <View style={s.card}>
                  <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" }}>
                    <Text style={{ fontSize: 12.5, color: C.ink3 }}>Collected</Text>
                    <Text style={[s.amt, { fontSize: 17 }]}>
                      {rupees(t.ledger.depositCollected)}{" "}
                      <Text style={{ color: C.ink4, fontSize: 13 }}>of {rupees(t.ledger.depositTarget)}</Text>
                    </Text>
                  </View>
                  <View style={s.bar}>
                    <View style={[s.barFill, { width: `${depositPct}%` }]} />
                  </View>
                  <View style={s.barLabels}>
                    <Text style={s.barLabelText}>In progress</Text>
                    <Text style={[s.barLabelText, { color: C.lac }]}>{rupees(depositRemaining)} to collect</Text>
                  </View>

                  {collecting === "deposit" ? (
                    collectForm("deposit", depositRemaining)
                  ) : (
                    <Btn
                      title={`Collect deposit · ${rupees(depositRemaining)}`}
                      icon="wallet"
                      onPress={() => openCollect("deposit", depositRemaining)}
                      style={{ marginTop: 14 }}
                    />
                  )}
                </View>
              </>
            )}

            {msg && collecting === null && (
              <Text style={[s.hint, { textAlign: "center", marginTop: 10 }]}>{msg}</Text>
            )}

            <Eyebrow label="Ledger" />
            <View style={s.seg}>
              {(
                [
                  { k: "months" as Tab, label: "Month by month" },
                  { k: "all" as Tab, label: `All payments (${payments.data?.length ?? 0})` },
                ]
              ).map((opt) => (
                <Pressable
                  key={opt.k}
                  accessibilityRole="button"
                  style={[s.segBtn, tab === opt.k && s.segBtnOn]}
                  onPress={() => setTab(opt.k)}
                >
                  <Text style={[s.segText, tab === opt.k && s.segTextOn]}>{opt.label}</Text>
                </Pressable>
              ))}
            </View>

            {/* Same component the tenant sees, so the figures can never diverge.
                hideHero: the outstanding balance is already shown in the hero
                above — don't show it a second time here. */}
            {tab === "months" && statement.data && (
              <View style={{ marginTop: 4 }}>
                <StatementView data={statement.data} hideHero />
              </View>
            )}
            {tab === "months" && statement.isLoading && <Loading />}

            {tab === "all" && (
              <View style={[s.cardRows, { marginTop: 14 }]}>
                {payments.data?.length === 0 && (
                  <Text style={{ paddingVertical: 16, fontSize: 12.5, color: C.ink3, textAlign: "center" }}>
                    No payments recorded yet.
                  </Text>
                )}
                {payments.data?.map((p, i) => (
                  <Pressable
                    key={p.id}
                    accessibilityRole="button"
                    style={({ pressed }) => [
                      s.row,
                      i === (payments.data?.length ?? 0) - 1 && s.rowLast,
                      pressed && { opacity: 0.6 },
                    ]}
                    onPress={() => router.push(`/payment/${p.id}`)}
                  >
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
                        n={p.method === "screenshot" ? "cam" : "wallet"}
                        size={14}
                        color={p.status === "approved" ? C.settled : p.status === "rejected" ? C.lac : C.due}
                      />
                    </View>
                    <View style={s.tx}>
                      <Text style={[s.txTitle, { textTransform: "capitalize" }]}>
                        {p.method} · {p.type}
                      </Text>
                      <Text style={s.txSub}>
                        {new Date(p.created_at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}
                      </Text>
                    </View>
                    <View style={s.rt}>
                      <Text style={[s.amt, p.status === "approved" && { color: C.settled }]}>{rupees(p.amount)}</Text>
                      <Text style={[s.amtSub, { textTransform: "capitalize" }]}>{p.status.replace("_", " ")}</Text>
                    </View>
                  </Pressable>
                ))}
              </View>
            )}

            {/* Reference, not a daily job — folded away, with the phone kept on
                the row since that's the one an owner actually reaches for. */}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Tenant details"
              onPress={() => setShowDetails((v) => !v)}
              style={({ pressed }) => [s.card, { marginTop: 18 }, pressed && { opacity: 0.7 }]}
            >
              <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                <View style={s.tx}>
                  <Text style={s.txTitle}>Tenant details</Text>
                  <Text style={[s.txSub, s.mono]}>+91 {t.tenancy.phone}</Text>
                </View>
                <Icon n="chev" size={14} color={C.ink4} />
              </View>

              {showDetails && (
                <>
                  <View style={[s.lg, { marginTop: 12 }]}>
                    <View style={s.lr}>
                      <Text style={s.lrLabel}>Unit</Text>
                      <Text style={s.lrValue}>
                        {t.property?.name} · {t.unit?.label}
                      </Text>
                    </View>
                    <View style={s.lr}>
                      <Text style={s.lrLabel}>Monthly rent</Text>
                      <Text style={s.lrValue}>{rupees(t.tenancy.rent_amount)}</Text>
                    </View>
                    <View style={s.lr}>
                      <Text style={s.lrLabel}>Deposit agreed</Text>
                      <Text style={s.lrValue}>{rupees(t.tenancy.deposit_target)}</Text>
                    </View>
                    <View style={s.lr}>
                      <Text style={s.lrLabel}>Move-in date</Text>
                      <Text style={s.lrValue}>{t.tenancy.move_in_date}</Text>
                    </View>
                    <View style={s.lr}>
                      <Text style={s.lrLabel}>Billing</Text>
                      <Text style={s.lrValue}>
                        {t.tenancy.is_primary_payer === 1 ? "Primary payer" : "Roommate"}
                      </Text>
                    </View>
                    <View style={[s.lr, s.lrLast]}>
                      <Text style={s.lrLabel}>On the app</Text>
                      <Text style={s.lrValue}>{t.tenancy.is_offline === 1 ? "No" : "Yes"}</Text>
                    </View>
                  </View>
                  {t.tenancy.status !== "archived" && (
                    <Btn
                      title="Edit details"
                      variant="ghost"
                      small
                      onPress={() => router.push(`/tenants/${id}/edit`)}
                      style={{ marginTop: 10 }}
                    />
                  )}
                </>
              )}
            </Pressable>

            {t.tenancy.status !== "archived" && (
              <Btn
                title="Start move-out"
                variant="ghost"
                icon="out"
                onPress={() => router.push(`/tenants/${id}/moveout`)}
                style={{ marginTop: 10 }}
              />
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
