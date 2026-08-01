import { useState } from "react";
import { View, Text, ScrollView, Pressable } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api, ApiError, type Property } from "../../src/lib/api";
import { Icon, Field, Btn } from "../../src/components/ui";
import { s } from "../../src/theme";

type PropType = "standalone" | "building";
type NamingPattern = "numeric" | "alpha";

interface CreatePropertyResponse {
  property: Property;
  units: { id: string; label: string }[];
}

export default function NewProperty() {
  const router = useRouter();
  const qc = useQueryClient();

  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [city, setCity] = useState("");
  const [pincode, setPincode] = useState("");
  const [type, setType] = useState<PropType>("building");
  const [unitCount, setUnitCount] = useState("5");
  const [namingPattern, setNamingPattern] = useState<NamingPattern>("numeric");
  const [error, setError] = useState<string | null>(null);

  const create = useMutation({
    mutationFn: () =>
      api.post<CreatePropertyResponse>("/properties", {
        name: name.trim(),
        address: address.trim(),
        city: city.trim(),
        pincode: pincode.trim(),
        type,
        ...(type === "building" ? { unitCount: Number(unitCount), namingPattern } : {}),
      }),
    onSuccess: (res) => {
      void qc.invalidateQueries({ queryKey: ["properties"] });
      void qc.invalidateQueries({ queryKey: ["dashboard"] });
      router.replace(`/property/${res.property.id}`);
    },
    onError: (e: Error) => setError(e instanceof ApiError ? e.message : "Couldn't create that property."),
  });

  const pincodeValid = /^\d{6}$/.test(pincode);
  const unitCountValid =
    type === "standalone" ||
    (Number.isInteger(Number(unitCount)) && Number(unitCount) >= 1 && Number(unitCount) <= 500);
  const valid = !!name.trim() && !!address.trim() && !!city.trim() && pincodeValid && unitCountValid;

  return (
    <SafeAreaView style={s.screen} edges={["top"]}>
      <View style={[s.ab, s.abRule]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back"
          style={[s.iconBtn, s.backBtn]}
          onPress={() => (router.canGoBack() ? router.back() : router.replace("/properties"))}
        >
          <Icon n="back" size={14} />
        </Pressable>
        <Text style={s.abTitle}>Add a property</Text>
      </View>

      <ScrollView contentContainerStyle={s.scroll}>
        <Field label="Property name" value={name} onChangeText={setName} placeholder="Sunrise Apartments" autoFocus />
        <Field label="Address" value={address} onChangeText={setAddress} placeholder="12 MG Road" />
        <Field label="City" value={city} onChangeText={setCity} placeholder="Bengaluru" />
        <Field
          label="Pincode"
          value={pincode}
          onChangeText={(t) => setPincode(t.replace(/\D/g, ""))}
          placeholder="560001"
          keyboardType="number-pad"
          maxLength={6}
          mono
        />

        <View style={s.field}>
          <Text style={s.label}>PROPERTY TYPE</Text>
          <View style={s.seg}>
            {(
              [
                { k: "building" as PropType, label: "Building" },
                { k: "standalone" as PropType, label: "Standalone house" },
              ]
            ).map((opt) => (
              <Pressable
                key={opt.k}
                accessibilityRole="button"
                style={[s.segBtn, type === opt.k && s.segBtnOn]}
                onPress={() => setType(opt.k)}
              >
                <Text style={[s.segText, type === opt.k && s.segTextOn]}>{opt.label}</Text>
              </Pressable>
            ))}
          </View>
        </View>

        {type === "building" && (
          <>
            <Field
              label="Number of units"
              value={unitCount}
              onChangeText={(t) => setUnitCount(t.replace(/\D/g, ""))}
              placeholder="5"
              keyboardType="number-pad"
              maxLength={3}
              mono
              hint={unitCountValid || !unitCount ? undefined : "Must be between 1 and 500."}
              hintBad={!unitCountValid && !!unitCount}
            />
            <View style={s.field}>
              <Text style={s.label}>UNIT LABELS</Text>
              <View style={s.seg}>
                {(
                  [
                    { k: "numeric" as NamingPattern, label: "101, 102, …" },
                    { k: "alpha" as NamingPattern, label: "A, B, C…" },
                  ]
                ).map((opt) => (
                  <Pressable
                    key={opt.k}
                    accessibilityRole="button"
                    style={[s.segBtn, namingPattern === opt.k && s.segBtnOn]}
                    onPress={() => setNamingPattern(opt.k)}
                  >
                    <Text style={[s.segText, namingPattern === opt.k && s.segTextOn]}>{opt.label}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
          </>
        )}

        <Btn
          title={create.isPending ? "Creating…" : "Create property"}
          onPress={() => {
            setError(null);
            create.mutate();
          }}
          disabled={!valid || create.isPending}
          style={{ marginTop: 6 }}
        />
        {error && <Text style={[s.hint, s.hintBad, { textAlign: "center", marginTop: 10 }]}>{error}</Text>}
      </ScrollView>
    </SafeAreaView>
  );
}
