import { View, Text, Pressable } from "react-native";
import { useRouter } from "expo-router";
import { rupees, type Statement, type StatementPayment } from "../lib/api";
import { Icon, Chip, Eyebrow } from "./ui";
import { C, s } from "../theme";

function shortDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

function methodLabel(m: StatementPayment["method"]): string {
  return m === "razorpay" ? "Online" : m === "screenshot" ? "Proof" : "Recorded";
}

/**
 * Month-by-month rent history with carry-forward. Rendered identically for the
 * tenant and the owner so both are always looking at the same figures.
 *
 * `hideHero` skips the outstanding-balance banner — for screens (like the
 * owner's tenant ledger) that already show that same figure above this
 * component, so it isn't repeated on screen.
 */
export function StatementView({ data, hideHero }: { data: Statement; hideHero?: boolean }) {
  const router = useRouter();
  const settled = data.totalOutstanding <= 0;

  return (
    <>
      {!hideHero && (
        <View style={[s.hero, { backgroundColor: settled ? C.settled : C.lac }]}>
          <View style={[s.heroStripe, { backgroundColor: "rgba(255,255,255,0.5)" }]} />
          <Text style={s.heroLabel}>{settled ? "ALL SETTLED" : "TOTAL OUTSTANDING"}</Text>
          <Text style={s.heroFig}>{rupees(data.totalOutstanding)}</Text>
          <Text style={s.heroSub}>
            {rupees(data.totalPaid)} paid of {rupees(data.totalDue)} billed
          </Text>
        </View>
      )}

      {data.credit > 0 && (
        <View style={{ marginTop: 10 }}>
          <View style={[s.bn, { backgroundColor: C.settledSoft, borderColor: "#C5DFD2" }]}>
            <Icon n="wallet" size={14} color={C.settled} />
            <View style={{ flex: 1 }}>
              <Text style={[s.bnTitle, { color: "#1E5540" }]}>{rupees(data.credit)} in credit</Text>
              <Text style={[s.bnBody, { color: "#1E5540" }]}>
                Paid beyond everything owed. This comes off the next bill automatically.
              </Text>
            </View>
          </View>
        </View>
      )}

      {/* ---- Month-by-month ---- */}
      <Eyebrow label="Month by month" count={data.months.length} />
      {data.months.length === 0 ? (
        <Text style={{ paddingVertical: 16, fontSize: 12.5, color: C.ink3, textAlign: "center" }}>
          No bills raised yet.
        </Text>
      ) : (
        <View style={s.lg}>
          <View style={[s.lr, s.lrHead]}>
            <Text style={[s.lrLabel, s.lrHeadLabel]}>Month</Text>
            <Text style={[s.lrHeadLabel, { width: 66, textAlign: "right" }]}>Due</Text>
            <Text style={[s.lrHeadLabel, { width: 66, textAlign: "right" }]}>Paid</Text>
            <Text style={[s.lrHeadLabel, { width: 70, textAlign: "right" }]}>Pending</Text>
          </View>
          {data.months.map((m, i) => (
            <View key={m.month ?? "opening"} style={[s.lr, i === data.months.length - 1 && s.lrLast]}>
              <Text style={[s.lrLabel, { fontSize: 12 }]} numberOfLines={1}>
                {m.label}
              </Text>
              <Text style={[s.lrValue, { width: 66, textAlign: "right" }]}>{rupees(m.due)}</Text>
              <Text style={[s.lrValue, { width: 66, textAlign: "right", color: C.settled }]}>
                {rupees(m.paid)}
              </Text>
              <Text
                style={[
                  s.lrValue,
                  { width: 70, textAlign: "right", color: m.outstanding > 0 ? C.lac : C.ink4 },
                ]}
              >
                {rupees(m.outstanding)}
              </Text>
            </View>
          ))}
          <View style={[s.lr, s.lrTotal, s.lrLast]}>
            <Text style={s.lrLabel}>Total</Text>
            <Text style={[s.lrValue, { width: 66, textAlign: "right" }]}>{rupees(data.totalDue)}</Text>
            <Text style={[s.lrValue, { width: 66, textAlign: "right", color: C.settled }]}>
              {rupees(data.totalPaid)}
            </Text>
            <Text
              style={[
                s.lrValue,
                s.lrTotalValue,
                { width: 70, textAlign: "right", color: data.totalOutstanding > 0 ? C.lac : C.settled },
              ]}
            >
              {rupees(data.totalOutstanding)}
            </Text>
          </View>
        </View>
      )}

      {/* ---- How each payment was applied ---- */}
      <Eyebrow label="How each payment was applied" count={data.payments.length} />
      {data.payments.length === 0 ? (
        <Text style={{ paddingVertical: 16, fontSize: 12.5, color: C.ink3, textAlign: "center" }}>
          No approved payments yet.
        </Text>
      ) : (
        data.payments.map((p) => (
          <Pressable
            key={p.id}
            accessibilityRole="button"
            accessibilityLabel={`Payment of ${rupees(p.amount)} on ${shortDate(p.createdAt)}`}
            style={({ pressed }) => [s.card, s.gap, pressed && { opacity: 0.85 }]}
            onPress={() => router.push(`/payment/${p.id}`)}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: 11 }}>
              <View style={[s.av, { backgroundColor: C.settledSoft }]}>
                <Icon n={p.method === "screenshot" ? "cam" : "wallet"} size={14} color={C.settled} />
              </View>
              <View style={s.tx}>
                <Text style={s.txTitle}>{rupees(p.amount)} received</Text>
                <Text style={s.txSub}>
                  {shortDate(p.createdAt)} · {methodLabel(p.method)}
                </Text>
              </View>
              <Icon n="chev" color={C.ink4} />
            </View>

            {/* The allocation waterfall — how this specific payment was split
                across whatever was owed, oldest charge first. */}
            <View style={{ marginTop: 12 }}>
              <Text style={{ fontSize: 9.5, fontWeight: "800", letterSpacing: 1, color: C.ink4 }}>
                APPLIED TO
              </Text>
              <View style={{ marginTop: 6, paddingLeft: 4 }}>
                {p.allocations.map((a, j) => (
                  <View
                    key={`${a.month ?? "opening"}-${j}`}
                    style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 3 }}
                  >
                    <Text style={{ color: C.ink4, fontSize: 12 }}>↳</Text>
                    <Text style={{ flex: 1, fontSize: 12.5, color: C.ink2 }}>
                      {j === 0 && p.allocations.length > 1 ? "cleared " : ""}
                      {a.label}
                    </Text>
                    <Text style={[s.amt, { fontSize: 12.5, color: C.settled }]}>{rupees(a.amount)}</Text>
                  </View>
                ))}
                {p.creditAdded > 0 && (
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 3 }}>
                    <Text style={{ color: C.ink4, fontSize: 12 }}>↳</Text>
                    <Text style={{ flex: 1, fontSize: 12.5, color: C.ink2 }}>kept as credit</Text>
                    <Text style={[s.amt, { fontSize: 12.5, color: C.settled }]}>{rupees(p.creditAdded)}</Text>
                  </View>
                )}
              </View>
            </View>
          </Pressable>
        ))
      )}
    </>
  );
}

export { shortDate, methodLabel };
