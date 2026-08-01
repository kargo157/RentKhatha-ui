import { View, Text } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Icon, Btn } from "../src/components/ui";
import { C, s } from "../src/theme";

export default function NotFound() {
  const router = useRouter();

  return (
    <SafeAreaView style={s.screen} edges={["top", "bottom"]}>
      <View style={[s.centerCol, { alignItems: "center" }]}>
        <View
          style={{
            width: 60,
            height: 60,
            borderRadius: 16,
            backgroundColor: C.paper2,
            alignItems: "center",
            justifyContent: "center",
            marginBottom: 18,
          }}
        >
          <Icon n="alert" size={26} color={C.ink3} />
        </View>
        <Text style={[s.displayMd, { textAlign: "center" }]}>That page doesn't exist</Text>
        <Text style={[s.bodyText, { marginTop: 9, textAlign: "center" }]}>
          The link may be out of date, or the screen may have moved.
        </Text>
        <Btn title="Go home" onPress={() => router.replace("/")} style={{ marginTop: 22, alignSelf: "stretch" }} />
      </View>
    </SafeAreaView>
  );
}
