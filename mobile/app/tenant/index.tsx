import { View, Text, ScrollView, Pressable } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { api, rupees, monthLabel, type MyTenancy, type Bill, type Payment, type Invite } from "../../src/lib/api";
import { useMe } from "../../src/lib/auth";
import { Icon, Btn, Eyebrow, Loading, ErrorState, Empty, Chip, pullToRefresh } from "../../src/components/ui";
import { C, s } from "../../src/theme";

function daysLeft(iso: string): number {
  return Math.ceil((new Date(iso).getTime() - Date.now()) / 86_400_000);
}

export default function TenantHome() {
  const me = useMe();
  const router = useRouter();

  const mine = useQuery({
    queryKey: ["my-tenancies"],
    queryFn: () => api.get<MyTenancy[]>("/me/tenancies"),
  });

  // An invite is the only thing a tenant can act on before they have a
  // tenancy, so it belongs on the home screen rather than behind a tab.
  const invites = useQuery({
    queryKey: ["my-pending-invites"],
    queryFn: () => api.get<Invite[]>("/pending-invites"),
  });
  const openInvites = (invites.data ?? []).filter((i) => !i.expired && daysLeft(i.expires_at) > 0);

  // A tenant almost always has exactly one active tenancy; take the newest.
  const t = mine.data?.[0];
  const tenancyId = t?.tenancy.id;

  const bills = useQuery({
    queryKey: ["my-bills", tenancyId],
    queryFn: () => api.get<Bill[]>(`/tenants/${tenancyId}/bills`),
    enabled: !!tenancyId,
  });
  const payments = useQuery({
    queryKey: ["my-payments", tenancyId],
    queryFn: () => api.get<Payment[]>(`/tenants/${tenancyId}/payments`),
    enabled: !!tenancyId,
  });

  const latest = bills.data?.[bills.data.length - 1];
  const balance = t?.ledger.rentBalance ?? 0;
  const settled = balance <= 0;
  const rentDue = Math.max(0, balance);
  const depositDue = Math.max(0, t?.ledger.depositRemaining ?? 0);
  const pending = (payments.data ?? []).filter((p) => p.status === "pending_review");
  const rejected = (payments.data ?? []).filter((p) => p.status === "rejected");
  const depositPct =
    t && t.ledger.depositTarget > 0
      ? Math.min(100, (t.ledger.depositCollected / t.ledger.depositTarget) * 100)
      : 0;

  return (
    <SafeAreaView style={s.screen} edges={["top"]}>
      <View style={s.ab}>
        <View style={{ flex: 1 }}>
          <Text style={s.abTitle}>Hello, {me.data?.name?.split(" ")[0]}</Text>
          <Text style={s.abSub}>
            {t?.property ? `${t.property.name} · Unit ${t.unit?.label ?? ""}` : "Your tenancy"}
          </Text>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={s.scroll}
        refreshControl={pullToRefresh(mine, invites, bills, payments)}
      >
        {mine.isLoading && <Loading />}
        {mine.error && <ErrorState message={(mine.error as Error).message} onRetry={() => void mine.refetch()} />}

        {openInvites.length > 0 && (
          <>
            <Eyebrow
              label={openInvites.length === 1 ? "Invitation" : "Invitations"}
              count={openInvites.length}
            />
            {openInvites.map((inv) => {
              const left = daysLeft(inv.expires_at);
              return (
                <View key={inv.id} style={[s.card, s.gap]}>
                  <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 11 }}>
                    <View style={[s.av, { backgroundColor: C.dueSoft }]}>
                      <Icon n="link" size={14} color={C.due} />
                    </View>
                    <View style={s.tx}>
                      <Text style={s.txTitle}>{inv.propertyName ?? "A property"}</Text>
                      <Text style={s.txSub}>
                        Unit {inv.unitLabel ?? "—"}
                        {inv.ownerName ? ` · from ${inv.ownerName}` : ""}
                      </Text>
                    </View>
                    <Chip kind="due">{`${left}d left`}</Chip>
                  </View>

                  <View style={[s.lg, { marginTop: 11 }]}>
                    <View style={s.lr}>
                      <Text style={s.lrLabel}>Rent</Text>
                      <Text style={s.lrValue}>{rupees(inv.rent_amount)}</Text>
                    </View>
                    <View style={s.lr}>
                      <Text style={s.lrLabel}>Deposit</Text>
                      <Text style={s.lrValue}>{rupees(inv.deposit_target)}</Text>
                    </View>
                    <View style={[s.lr, s.lrLast]}>
                      <Text style={s.lrLabel}>Move-in</Text>
                      <Text style={s.lrValue}>{inv.move_in_date}</Text>
                    </View>
                  </View>

                  <Btn
                    title="Review and accept"
                    tone="lac"
                    onPress={() => router.push(`/invite/${inv.token}`)}
                    style={{ marginTop: 11 }}
                  />
                </View>
              );
            })}
          </>
        )}

        {mine.data && mine.data.length === 0 && openInvites.length === 0 && (
          <Empty
            icon="user"
            title="No tenancy yet"
            body="Once your owner adds you to a unit, your rent, bills and receipts will show up here."
          />
        )}

        {t && (
          <>
            <View style={[s.hero, { backgroundColor: settled ? C.settled : C.lac }]}>
              <View style={[s.heroStripe, { backgroundColor: "rgba(255,255,255,0.5)" }]} />
              <Text style={s.heroLabel}>{settled ? "ALL SETTLED" : "BALANCE DUE"}</Text>
              <Text style={s.heroFig}>{rupees(Math.max(0, balance))}</Text>
              <Text style={s.heroSub}>
                {settled
                  ? "You're all caught up — nothing owed right now."
                  : latest
                    ? `${monthLabel(latest.month)} rent · due on the 5th`
                    : "Across all months"}
              </Text>
            </View>

            {rejected.length > 0 && (
              <View style={{ marginTop: 10 }}>
                <Pressable accessibilityRole="button" onPress={() => router.push("/tenant/submissions")}>
                  <View style={[s.bn, { backgroundColor: C.lacSoft, borderColor: C.lacLine }]}>
                    <Icon n="alert" size={14} color={C.lac} />
                    <View style={{ flex: 1 }}>
                      <Text style={[s.bnTitle, { color: C.lac }]}>A proof was rejected</Text>
                      <Text style={[s.bnBody, { color: C.lac }]}>
                        Tap to read your owner's reason and send a new one.
                      </Text>
                    </View>
                  </View>
                </Pressable>
              </View>
            )}

            {pending.length > 0 && (
              <View style={{ marginTop: 10 }}>
                <View style={[s.bn, { backgroundColor: C.dueSoft, borderColor: "#EFDCB8" }]}>
                  <Icon n="info" size={14} color={C.due} />
                  <View style={{ flex: 1 }}>
                    <Text style={[s.bnTitle, { color: C.due }]}>
                      {pending.length} {pending.length === 1 ? "proof" : "proofs"} awaiting approval
                    </Text>
                    <Text style={[s.bnBody, { color: C.due }]}>
                      Your balance updates once your owner approves.
                    </Text>
                  </View>
                </View>
              </View>
            )}

            {latest && (
              <>
                <Eyebrow label={`${monthLabel(latest.month)} bill`} />
                <View style={s.lg}>
                  <View style={s.lr}>
                    <Text style={s.lrLabel}>Rent</Text>
                    <Text style={s.lrValue}>{rupees(latest.rent_amount)}</Text>
                  </View>
                  {latest.water_share > 0 && (
                    <View style={s.lr}>
                      <Text style={s.lrLabel}>Water share</Text>
                      <Text style={s.lrValue}>{rupees(latest.water_share)}</Text>
                    </View>
                  )}
                  {latest.cleaning_share > 0 && (
                    <View style={s.lr}>
                      <Text style={s.lrLabel}>Cleaning share</Text>
                      <Text style={s.lrValue}>{rupees(latest.cleaning_share)}</Text>
                    </View>
                  )}
                  {latest.other_charges > 0 && (
                    <View style={s.lr}>
                      <Text style={s.lrLabel}>Other charges</Text>
                      <Text style={s.lrValue}>{rupees(latest.other_charges)}</Text>
                    </View>
                  )}
                  <View style={[s.lr, s.lrTotal, s.lrLast]}>
                    <Text style={s.lrLabel}>Bill total</Text>
                    <Text style={[s.lrValue, s.lrTotalValue]}>{rupees(latest.total_amount)}</Text>
                  </View>
                </View>
              </>
            )}

            <Eyebrow label="Security deposit" />
            <View style={s.card}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" }}>
                <Text style={{ fontSize: 12.5, color: C.ink3 }}>Paid so far</Text>
                <Text style={[s.amt, { fontSize: 16 }]}>
                  {rupees(t.ledger.depositCollected)}{" "}
                  <Text style={{ color: C.ink4, fontSize: 13 }}>of {rupees(t.ledger.depositTarget)}</Text>
                </Text>
              </View>
              <View style={s.bar}>
                <View style={[s.barFill, { width: `${depositPct}%` }]} />
              </View>
              {t.ledger.depositRemaining > 0 && (
                <View style={s.barLabels}>
                  <Text style={s.barLabelText}>In progress</Text>
                  <Text style={[s.barLabelText, { color: C.lac }]}>{rupees(t.ledger.depositRemaining)} left</Text>
                </View>
              )}
            </View>

            <Eyebrow label="Recent" count={payments.data?.length ?? 0} />
            <View style={s.cardRows}>
              {(payments.data ?? []).length === 0 && (
                <Text style={{ paddingVertical: 16, fontSize: 12.5, color: C.ink3, textAlign: "center" }}>
                  No payments yet.
                </Text>
              )}
              {(payments.data ?? []).slice(0, 4).map((p, i, arr) => (
                <View key={p.id} style={[s.row, i === arr.length - 1 && s.rowLast]}>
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
                    <Text style={s.amt}>{rupees(p.amount)}</Text>
                    <Chip
                      kind={p.status === "approved" ? "paid" : p.status === "rejected" ? "over" : "due"}
                      tiny
                    >
                      {p.status.replace("_", " ")}
                    </Chip>
                  </View>
                </View>
              ))}
            </View>

            {/* Rent and deposit are separate ledgers, so they get separate
                buttons — each showing what that ledger actually owes. */}
            <Btn
              title={rentDue > 0 ? `Pay rent · ${rupees(rentDue)}` : "Rent fully settled"}
              tone="lac"
              onPress={() => router.push("/tenant/pay?type=rent")}
              disabled={rentDue <= 0}
              style={{ marginTop: 4 }}
            />
            <Btn
              title={depositDue > 0 ? `Pay deposit · ${rupees(depositDue)}` : "Deposit fully paid"}
              onPress={() => router.push("/tenant/pay?type=deposit")}
              disabled={depositDue <= 0}
              style={{ marginTop: 9 }}
            />
            <Btn
              title="Send proof"
              variant="ghost"
              icon="cam"
              onPress={() => router.push("/tenant/upload-proof")}
              style={{ marginTop: 9 }}
            />
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
