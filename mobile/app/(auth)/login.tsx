import { useState } from "react";
import { View, Text, ScrollView, Pressable, KeyboardAvoidingView, Platform } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { api, ApiError, type Role } from "../../src/lib/api";
import { useAuthActions } from "../../src/lib/auth";
import { Btn, Field, Banner, Icon } from "../../src/components/ui";
import { C, s } from "../../src/theme";

type Step = "phone" | "otp" | "role" | "profile";

interface VerifyResponse {
  newUser: boolean;
  token?: string;
}

export default function Login() {
  const [step, setStep] = useState<Step>("phone");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [devCode, setDevCode] = useState<string | null>(null);
  const [role, setRole] = useState<Role>("owner");
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const { signIn } = useAuthActions();
  const phoneValid = /^[6-9]\d{9}$/.test(phone);

  async function requestOtp() {
    setError(null);
    setBusy(true);
    try {
      const res = await api.post<{ devCode: string }>("/auth/otp/request", { phone });
      // No SMS gateway in a dev environment, so the code is surfaced rather
      // than silently unavailable.
      setDevCode(res.devCode);
      setStep("otp");
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Couldn't send the code.");
    } finally {
      setBusy(false);
    }
  }

  async function verify(extra?: { name: string; role: Role }) {
    setError(null);
    setBusy(true);
    try {
      const res = await api.post<VerifyResponse>("/auth/otp/verify", { phone, code, ...(extra ?? {}) });
      if (res.newUser) setStep("role");
      else if (res.token) await signIn(res.token);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Couldn't verify that code.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={s.screen} edges={["top", "bottom"]}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        {step !== "phone" && (
          <View style={s.ab}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Back"
              style={[s.iconBtn, s.backBtn]}
              onPress={() => {
                setError(null);
                setStep(step === "otp" ? "phone" : "otp");
              }}
            >
              <Icon n="back" size={14} />
            </Pressable>
          </View>
        )}

        <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: "center", paddingHorizontal: 22 }}>
          {step === "phone" && (
            <>
              <Text style={s.displayLg}>Sign in</Text>
              <Text style={[s.bodyText, { marginTop: 9, marginBottom: 26 }]}>
                We'll text you a code. Owners and tenants both start here.
              </Text>
              <Field
                label="Mobile number"
                value={phone}
                onChangeText={(t) => setPhone(t.replace(/\D/g, ""))}
                placeholder="98450 41127"
                prefix="+91"
                keyboardType="phone-pad"
                maxLength={10}
                mono
                hint={error ?? "Standard SMS rates apply."}
                hintBad={!!error}
              />
              <Btn title={busy ? "Sending…" : "Send code"} onPress={requestOtp} disabled={!phoneValid || busy} />
            </>
          )}

          {step === "otp" && (
            <>
              <Text style={s.displayMd}>Enter the code</Text>
              <Text style={[s.bodyText, { marginTop: 8, marginBottom: 22 }]}>
                Sent to <Text style={{ color: C.ink, fontFamily: s.mono.fontFamily }}>+91 {phone}</Text>
              </Text>
              <Field
                label="6-digit code"
                value={code}
                onChangeText={(t) => setCode(t.replace(/\D/g, ""))}
                placeholder="••••••"
                keyboardType="number-pad"
                maxLength={6}
                mono
                autoFocus
                hint={error ?? undefined}
                hintBad={!!error}
              />
              {devCode && (
                <View style={{ marginBottom: 16 }}>
                  <Banner tone="ink" title="Dev mode">
                    {`No SMS gateway in this environment. Your code is ${devCode}`}
                  </Banner>
                </View>
              )}
              <Btn title={busy ? "Checking…" : "Verify"} onPress={() => verify()} disabled={code.length !== 6 || busy} />
              <Btn title="Send a new code" variant="ghost" onPress={requestOtp} disabled={busy} style={{ marginTop: 9 }} />
            </>
          )}

          {step === "role" && (
            <>
              <Text style={s.displayMd}>How will you{"\n"}use RentKhata?</Text>
              <Text style={[s.bodyText, { marginTop: 10, marginBottom: 22 }]}>
                You can't change this later, so pick carefully.
              </Text>
              {(
                [
                  { r: "owner" as Role, icon: "bldg", title: "I own properties", body: "Add buildings and units, invite tenants, track who has paid." },
                  { r: "tenant" as Role, icon: "user", title: "I rent a place", body: "See your bill, pay rent, keep your receipts." },
                ]
              ).map((opt) => (
                <Pressable
                  key={opt.r}
                  accessibilityRole="button"
                  style={({ pressed }) => [
                    s.card,
                    { marginBottom: 10, borderColor: C.line },
                    pressed && { borderColor: C.ink },
                  ]}
                  onPress={() => {
                    setRole(opt.r);
                    setStep("profile");
                  }}
                >
                  <View style={{ flexDirection: "row", gap: 12, alignItems: "flex-start" }}>
                    <View
                      style={{
                        width: 38,
                        height: 38,
                        borderRadius: 10,
                        backgroundColor: opt.r === "owner" ? C.ink : C.paper2,
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <Icon n={opt.icon} color={opt.r === "owner" ? "#fff" : C.ink2} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontFamily: s.displayMd.fontFamily, fontWeight: "700", fontSize: 16, color: C.ink }}>
                        {opt.title}
                      </Text>
                      <Text style={{ fontSize: 12.5, color: C.ink3, marginTop: 4, lineHeight: 18 }}>{opt.body}</Text>
                    </View>
                  </View>
                </Pressable>
              ))}
            </>
          )}

          {step === "profile" && (
            <>
              <Text style={s.displayMd}>Your details</Text>
              <Text style={[s.bodyText, { marginTop: 7, marginBottom: 20 }]}>
                {role === "owner" ? "Tenants will see your name on bills and receipts." : "Your owner will see this name."}
              </Text>
              <Field
                label="Full name"
                value={name}
                onChangeText={setName}
                placeholder="Ramesh Reddy"
                hint={error ?? undefined}
                hintBad={!!error}
                autoFocus
              />
              <Btn
                title={busy ? "Creating…" : "Save and continue"}
                onPress={() => verify({ name: name.trim(), role })}
                disabled={!name.trim() || busy}
              />
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
