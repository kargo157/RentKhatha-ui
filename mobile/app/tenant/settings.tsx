import { View, Text, ScrollView } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useQuery } from "@tanstack/react-query";
import { api, rupees, initials, type MyTenancy } from "../../src/lib/api";
import { useMe, useAuthActions } from "../../src/lib/auth";
import { Btn, Eyebrow, Banner, Chip, pullToRefresh } from "../../src/components/ui";
import { C, s } from "../../src/theme";

export default function TenantSettings() {
  const me = useMe();
  const { signOut } = useAuthActions();

  const mine = useQuery({
    queryKey: ["my-tenancies"],
    queryFn: () => api.get<MyTenancy[]>("/me/tenancies"),
  });
  const t = mine.data?.[0];

  return (
    <SafeAreaView style={s.screen} edges={["top"]}>
      <View style={s.ab}>
        <Text style={s.abTitle}>Settings</Text>
      </View>

      <ScrollView
        contentContainerStyle={s.scroll}
        refreshControl={pullToRefresh(mine)}
      >
        <View style={s.card}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <View style={[s.av, { width: 44, height: 44, borderRadius: 12, backgroundColor: C.ink }]}>
              <Text style={[s.avText, { color: "#fff", fontSize: 15 }]}>{initials(me.data?.name ?? "")}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: s.displayMd.fontFamily, fontWeight: "700", fontSize: 16, color: C.ink }}>
                {me.data?.name}
              </Text>
              <Text style={[s.txSub, s.mono]}>+91 {me.data?.phone}</Text>
            </View>
            <Chip kind="neut">Tenant</Chip>
          </View>
        </View>

        {t && (
          <>
            <Eyebrow label="Your tenancy" />
            <View style={s.lg}>
              <View style={s.lr}>
                <Text style={s.lrLabel}>Property</Text>
                <Text style={[s.lrValue, { fontFamily: undefined }]}>{t.property?.name ?? "—"}</Text>
              </View>
              <View style={s.lr}>
                <Text style={s.lrLabel}>Unit</Text>
                <Text style={s.lrValue}>{t.unit?.label ?? "—"}</Text>
              </View>
              <View style={s.lr}>
                <Text style={s.lrLabel}>Monthly rent</Text>
                <Text style={s.lrValue}>{rupees(t.tenancy.rent_amount)}</Text>
              </View>
              <View style={s.lr}>
                <Text style={s.lrLabel}>Moved in</Text>
                <Text style={s.lrValue}>{t.tenancy.move_in_date}</Text>
              </View>
              <View style={[s.lr, s.lrLast]}>
                <Text style={s.lrLabel}>Owner</Text>
                <Text style={[s.lrValue, { fontFamily: undefined }]}>{t.ownerName ?? "—"}</Text>
              </View>
            </View>
            <Text style={[s.hint, { marginTop: 8 }]}>
              These terms are set by your owner. Ask them if anything looks wrong.
            </Text>
          </>
        )}

        <Eyebrow label="About this build" />
        <Banner tone="ink">
          OTP codes are shown on screen and payments use a mock gateway — there's no SMS or Razorpay connection in this
          environment. Everything else is real.
        </Banner>

        <Btn title="Sign out" icon="out" variant="ghost" onPress={() => void signOut()} style={{ marginTop: 18 }} />
      </ScrollView>
    </SafeAreaView>
  );
}
