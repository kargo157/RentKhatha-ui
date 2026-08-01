import { useState } from "react";
import { View, Text, ScrollView, Pressable, RefreshControl } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import {
  api,
  rupees,
  monthLabel,
  currentMonth,
  initials,
  type Dashboard,
  type DashboardLine,
} from "../../src/lib/api";
import { Icon, Eyebrow, Chip, Loading, ErrorState, Empty, Banner } from "../../src/components/ui";
import { MonthFilter } from "../../src/components/MonthFilter";
import { C, s } from "../../src/theme";

function TenantRow({ line, last, onPress }: { line: DashboardLine; last: boolean; onPress: () => void }) {
  const overdue = line.bucket === "overdue";
  return (
    <Pressable
      accessibilityRole="button"
      style={({ pressed }) => [s.row, last && s.rowLast, pressed && { opacity: 0.6 }]}
      onPress={onPress}
    >
      <View style={[s.av, { backgroundColor: overdue ? C.lacSoft : C.dueSoft }]}>
        <Text style={[s.avText, { color: overdue ? C.lac : C.due }]}>{initials(line.name)}</Text>
      </View>
      <View style={s.tx}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Text style={s.txTitle} numberOfLines={1}>
            {line.name}
          </Text>
          {line.isOffline && (
            <Chip kind="neut" tiny>
              No app
            </Chip>
          )}
        </View>
        <Text style={s.txSub}>
          {line.propertyName} · {line.unitLabel}
        </Text>
      </View>
      <View style={s.rt}>
        <Text style={[s.amt, { color: overdue ? C.lac : C.due }]}>{rupees(line.rentBalance)}</Text>
      </View>
    </Pressable>
  );
}

export default function OwnerDashboard() {
  const [month, setMonth] = useState(currentMonth());
  const router = useRouter();

  const { data, isLoading, error, refetch, isRefetching } = useQuery({
    queryKey: ["dashboard", month],
    queryFn: () => api.get<Dashboard>(`/dashboard?month=${month}`),
  });

  // A tenant paying ahead (credit) can push collected past what was billed
  // this month — cap the displayed percentage so "104% collected" doesn't
  // read as a bug, while the real rupee figures alongside stay uncapped.
  const pct = data && data.expected > 0 ? Math.min(100, Math.round((data.collected / data.expected) * 100)) : 0;
  const heroBg = data && data.outstanding > 0 ? C.lac : C.settled;

  return (
    <SafeAreaView style={s.screen} edges={["top"]}>
      <View style={s.ab}>
        <View style={{ flex: 1 }}>
          <MonthFilter month={month} onChange={setMonth} />
          <Text style={[s.abSub, { marginTop: 6 }]}>Your khata</Text>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={s.scroll}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => void refetch()} tintColor={C.ink} />}
      >
        {isLoading && <Loading />}
        {error && <ErrorState message={(error as Error).message} onRetry={() => void refetch()} />}

        {data && data.properties.length === 0 && (
          <Empty
            icon="bldg"
            title="No properties yet"
            body="Add a building or a house, then invite your tenants. Their rent will start showing up here."
          />
        )}

        {data && data.properties.length > 0 && (
          <>
            <View style={[s.hero, { backgroundColor: heroBg }]}>
              <View style={[s.heroStripe, { backgroundColor: "rgba(255,255,255,0.5)" }]} />
              <Text style={s.heroLabel}>
                {data.outstanding > 0
                  ? data.expected > 0
                    ? "OUTSTANDING THIS MONTH"
                    : "OUTSTANDING — CARRIED OVER"
                  : "ALL SETTLED"}
              </Text>
              <Text style={s.heroFig}>{rupees(data.outstanding)}</Text>
              <Text style={s.heroSub}>
                {data.expected > 0
                  ? `${data.overdue.length + data.awaiting.length} tenant${
                      data.overdue.length + data.awaiting.length === 1 ? "" : "s"
                    } · due 5th`
                  : `No bills raised for ${monthLabel(month)} yet — this is what's owed from earlier months`}
              </Text>
              {/* Collected-in-rupees already has its own KPI tile below —
                  this bar only needs to add the one thing that tile can't:
                  progress relative to what's actually billed this month. */}
              {data.expected > 0 && (
                <>
                  <View style={[s.bar, s.barOnInk]}>
                    <View style={[s.barFill, { width: `${pct}%`, backgroundColor: "#fff" }]} />
                  </View>
                  <View style={{ marginTop: 6, alignItems: "flex-end" }}>
                    <Text style={[s.barLabelText, { color: "rgba(255,255,255,0.62)" }]}>
                      {pct}% of {rupees(data.expected)} billed
                    </Text>
                  </View>
                </>
              )}
            </View>

            <View style={s.kpis}>
              <View style={s.kpi}>
                <Text style={s.kpiLabel}>COLLECTED</Text>
                <Text style={[s.kpiFig, { color: C.settled }]}>{rupees(data.collected)}</Text>
              </View>
              <View style={s.kpi}>
                <Text style={s.kpiLabel}>OVERDUE</Text>
                <Text style={[s.kpiFig, { color: C.lac }]}>
                  {data.overdue.length} tenant{data.overdue.length === 1 ? "" : "s"}
                </Text>
              </View>
            </View>

            {data.pendingReviewCount > 0 && (
              <Pressable
                accessibilityRole="button"
                style={({ pressed }) => [
                  s.card,
                  s.gap,
                  { flexDirection: "row", alignItems: "center", gap: 11, backgroundColor: C.lacSoft, borderColor: C.lacLine, padding: 12 },
                  pressed && { opacity: 0.85 },
                ]}
                onPress={() => router.push("/(owner)/reviews")}
              >
                <View style={{ width: 32, height: 32, borderRadius: 9, backgroundColor: C.lac, alignItems: "center", justifyContent: "center" }}>
                  <Icon n="cam" size={14} color="#fff" />
                </View>
                <View style={s.tx}>
                  <Text style={[s.txTitle, { color: "#7C1620" }]}>
                    {data.pendingReviewCount} payment proof{data.pendingReviewCount === 1 ? "" : "s"} to review
                  </Text>
                  <Text style={[s.txSub, { color: "#9B3641" }]}>Tap to approve or reject</Text>
                </View>
                <Icon n="chev" color={C.lac} />
              </Pressable>
            )}

            {data.overdue.length > 0 && (
              <>
                <Eyebrow label="Overdue" count={data.overdue.length} />
                <View style={s.cardRows}>
                  {data.overdue.map((l, i) => (
                    <TenantRow
                      key={l.tenancyId}
                      line={l}
                      last={i === data.overdue.length - 1}
                      onPress={() => router.push(`/tenants/${l.tenancyId}`)}
                    />
                  ))}
                </View>
              </>
            )}

            {data.awaiting.length > 0 && (
              <>
                <Eyebrow label="Awaiting payment" count={data.awaiting.length} />
                <View style={s.cardRows}>
                  {data.awaiting.map((l, i) => (
                    <TenantRow
                      key={l.tenancyId}
                      line={l}
                      last={i === data.awaiting.length - 1}
                      onPress={() => router.push(`/tenants/${l.tenancyId}`)}
                    />
                  ))}
                </View>
              </>
            )}

            {data.overdue.length === 0 && data.awaiting.length === 0 && data.expected > 0 && (
              <View style={{ marginTop: 14 }}>
                <Banner tone="ok" title="Everyone has paid">
                  {`Nothing outstanding for ${monthLabel(month)}.`}
                </Banner>
              </View>
            )}

            <Eyebrow label="By property" />
            <View style={s.cardRows}>
              {data.properties.map((p, i) => (
                <Pressable
                  key={p.propertyId}
                  accessibilityRole="button"
                  style={({ pressed }) => [s.row, i === data.properties.length - 1 && s.rowLast, pressed && { opacity: 0.6 }]}
                  onPress={() => router.push(`/property/${p.propertyId}`)}
                >
                  <View style={s.av}>
                    <Icon n="bldg" size={14} />
                  </View>
                  <View style={s.tx}>
                    <Text style={s.txTitle}>{p.name}</Text>
                    <Text style={s.txSub}>
                      {p.unitCount} unit{p.unitCount === 1 ? "" : "s"} · {p.occupiedCount} occupied
                    </Text>
                  </View>
                  <View style={s.rt}>
                    <Text style={[s.amt, { color: C.settled }]}>{rupees(p.collected)}</Text>
                    {p.outstanding > 0 && <Text style={[s.amtSub, { color: C.lac, fontFamily: s.mono.fontFamily }]}>{rupees(p.outstanding)} due</Text>}
                  </View>
                </Pressable>
              ))}
            </View>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
