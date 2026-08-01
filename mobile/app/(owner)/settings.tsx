import { View, Text, ScrollView } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useMe, useAuthActions } from "../../src/lib/auth";
import { Btn, Chip, Eyebrow, Banner } from "../../src/components/ui";
import { C, s } from "../../src/theme";

export default function Settings() {
  const me = useMe();
  const { signOut } = useAuthActions();

  return (
    <SafeAreaView style={s.screen} edges={["top"]}>
      <View style={s.ab}>
        <Text style={s.abTitle}>Settings</Text>
      </View>
      <ScrollView contentContainerStyle={s.scroll}>
        <View style={[s.card, { flexDirection: "row", alignItems: "center", gap: 12 }]}>
          <View style={{ width: 46, height: 46, borderRadius: 12, backgroundColor: C.ink, alignItems: "center", justifyContent: "center" }}>
            <Text style={{ fontFamily: s.displayMd.fontFamily, fontWeight: "800", fontSize: 17, color: "#fff" }}>
              {me.data?.name?.slice(0, 2).toUpperCase()}
            </Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ fontFamily: s.displayMd.fontFamily, fontWeight: "700", fontSize: 16, color: C.ink }}>{me.data?.name}</Text>
            <Text style={[s.txSub, { fontFamily: s.mono.fontFamily }]}>+91 {me.data?.phone}</Text>
          </View>
          <Chip kind="neut">{me.data?.role ?? ""}</Chip>
        </View>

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
