import { useState } from "react";
import { View, Text, ScrollView, Pressable } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api, ApiError, rupees, type Invite } from "../../../src/lib/api";
import { Icon, Field, Btn, Eyebrow, Banner } from "../../../src/components/ui";
import { C, s } from "../../../src/theme";

type Mode = "invite" | "offline";

// Today as YYYY-MM-DD — the default move-in date.
function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export default function AddTenant() {
  const { id, asRoommate } = useLocalSearchParams<{ id: string; asRoommate?: string }>();
  const router = useRouter();
  const qc = useQueryClient();

  // Roommates are secondary occupants: not billed, don't receive reminders.
  // Submitting them with isPrimaryPayer: true would always 409 — the unit
  // already has a primary tenant, which is exactly why this button showed up.
  const isRoommate = asRoommate === "1";

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [rent, setRent] = useState("");
  const [deposit, setDeposit] = useState("");
  const [moveIn, setMoveIn] = useState(today());
  const [mode, setMode] = useState<Mode>("offline");
  // Offline-only: an existing tenant's ledger must not open at zero.
  const [openingBalance, setOpeningBalance] = useState("0");
  const [openingDeposit, setOpeningDeposit] = useState("0");
  const [error, setError] = useState<string | null>(null);
  const [invite, setInvite] = useState<Invite | null>(null);

  const terms = {
    name: name.trim(),
    phone: phone.trim(),
    rentAmount: Number(rent || 0),
    depositTarget: Number(deposit || 0),
    moveInDate: moveIn,
    isPrimaryPayer: !isRoommate,
  };

  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: ["unit", id] });
    void qc.invalidateQueries({ queryKey: ["property"] });
    void qc.invalidateQueries({ queryKey: ["property-tenants"] });
    void qc.invalidateQueries({ queryKey: ["dashboard"] });
    void qc.invalidateQueries({ queryKey: ["invites"] });
  };

  const addOffline = useMutation({
    mutationFn: () =>
      api.post<{ tenancy: { id: string } }>(`/units/${id}/tenants/offline`, {
        ...terms,
        openingBalance: Number(openingBalance || 0),
        openingDeposit: Number(openingDeposit || 0),
      }),
    onSuccess: (res) => {
      invalidate();
      router.replace(`/tenants/${res.tenancy.id}`);
    },
    onError: (e: Error) => setError(e instanceof ApiError ? e.message : "Couldn't add that tenant."),
  });

  const createInvite = useMutation({
    mutationFn: () => api.post<{ invite: Invite; shareUrl: string }>(`/units/${id}/invites`, { ...terms, expiresInDays: 7 }),
    onSuccess: (res) => {
      invalidate();
      setInvite(res.invite);
    },
    onError: (e: Error) => setError(e instanceof ApiError ? e.message : "Couldn't create that invite."),
  });

  const phoneValid = /^[6-9]\d{9}$/.test(phone);
  const dateValid = /^\d{4}-\d{2}-\d{2}$/.test(moveIn);
  const depositOk = Number(openingDeposit || 0) <= Number(deposit || 0);
  // A roommate isn't billed, so unlike a primary payer their rent can be 0.
  const rentValid = isRoommate ? Number(rent || 0) >= 0 : Number(rent || 0) > 0;
  const valid = !!terms.name && phoneValid && rentValid && dateValid && (mode === "invite" || depositOk);
  const busy = addOffline.isPending || createInvite.isPending;

  // Invite created — show the shareable link instead of the form (B7b).
  if (invite) {
    return (
      <SafeAreaView style={s.screen} edges={["top"]}>
        <View style={s.centerCol}>
          <View
            style={{
              width: 60,
              height: 60,
              borderRadius: 16,
              backgroundColor: C.ink,
              alignItems: "center",
              justifyContent: "center",
              marginBottom: 18,
            }}
          >
            <Icon n="check" size={26} color="#fff" />
          </View>
          <Text style={s.displayMd}>Invite ready for {invite.name.split(" ")[0]}</Text>
          <Text style={[s.bodyText, { marginTop: 9 }]}>
            Send them this link. They sign in with {invite.phone} and the unit is theirs.
          </Text>

          <View style={[s.card, { marginTop: 18, backgroundColor: C.paper }]}>
            <Text style={s.label}>INVITE CODE</Text>
            <Text style={[s.mono, { fontSize: 20, color: C.ink, fontWeight: "600", marginTop: 4 }]}>
              {invite.token}
            </Text>
            <Text style={[s.hint, { marginTop: 8 }]}>
              rentkhata.in/i/{invite.token} · expires{" "}
              {new Date(invite.expires_at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}
            </Text>
          </View>

          <View style={s.lg}>
            <View style={s.lr}>
              <Text style={s.lrLabel}>Rent</Text>
              <Text style={s.lrValue}>{rupees(invite.rent_amount)}</Text>
            </View>
            <View style={[s.lr, s.lrLast]}>
              <Text style={s.lrLabel}>Deposit target</Text>
              <Text style={s.lrValue}>{rupees(invite.deposit_target)}</Text>
            </View>
          </View>

          <Btn title="Done" onPress={() => router.replace(`/unit/${id}`)} style={{ marginTop: 20 }} />
          <Btn
            title="View all invites"
            variant="ghost"
            onPress={() => router.replace("/invites")}
            style={{ marginTop: 9 }}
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
          onPress={() => (router.canGoBack() ? router.back() : router.replace(`/unit/${id}`))}
        >
          <Icon n="back" size={14} />
        </Pressable>
        <Text style={s.abTitle}>{isRoommate ? "Add a roommate" : "Add tenant"}</Text>
      </View>

      <ScrollView contentContainerStyle={s.scroll}>
        {isRoommate && (
          <View style={{ marginBottom: 14 }}>
            <Banner tone="ink" title="Second occupant, not billed">
              They can share the unit and, if invited, see its status — but rent stays on the primary payer's ledger.
              Nothing is billed to a roommate directly.
            </Banner>
          </View>
        )}

        <Field label="Tenant name" value={name} onChangeText={setName} placeholder="Fatima Sheikh" autoFocus />
        <Field
          label="Mobile number"
          value={phone}
          onChangeText={(t) => setPhone(t.replace(/\D/g, ""))}
          placeholder="90080 22110"
          prefix="+91"
          keyboardType="phone-pad"
          maxLength={10}
          mono
        />

        <Eyebrow label="Terms" />
        <Field
          label={isRoommate ? "Monthly rent — optional" : "Monthly rent"}
          value={rent}
          onChangeText={(t) => setRent(t.replace(/\D/g, ""))}
          placeholder={isRoommate ? "0" : "12500"}
          prefix="₹"
          keyboardType="number-pad"
          mono
        />
        <Field
          label="Security deposit"
          value={deposit}
          onChangeText={(t) => setDeposit(t.replace(/\D/g, ""))}
          placeholder="50000"
          prefix="₹"
          keyboardType="number-pad"
          mono
          hint="Can be paid in instalments before or after move-in."
        />
        <Field
          label="Move-in date"
          value={moveIn}
          onChangeText={setMoveIn}
          placeholder="2026-08-01"
          maxLength={10}
          mono
          hint={dateValid ? undefined : "Use YYYY-MM-DD"}
          hintBad={!dateValid}
        />

        <Eyebrow label="How will they use RentKhata" />
        {(
          [
            {
              k: "invite" as Mode,
              icon: "link",
              title: "Invite to the app",
              body: "They pay in-app, upload proofs, see their own history and receipts.",
            },
            {
              k: "offline" as Mode,
              icon: "wallet",
              title: "Track without the app",
              body: "You record every payment yourself. No login for them.",
            },
          ]
        ).map((opt) => (
          <Pressable
            key={opt.k}
            accessibilityRole="button"
            style={[
              s.card,
              { marginBottom: 9, borderWidth: mode === opt.k ? 1.6 : 1, borderColor: mode === opt.k ? C.ink : C.line },
            ]}
            onPress={() => setMode(opt.k)}
          >
            <View style={{ flexDirection: "row", gap: 11, alignItems: "flex-start" }}>
              <View
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 9,
                  backgroundColor: mode === opt.k ? C.ink : C.paper2,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Icon n={opt.icon} size={15} color={mode === opt.k ? "#fff" : C.ink2} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 14, fontWeight: "700", color: C.ink }}>{opt.title}</Text>
                <Text style={{ fontSize: 12, color: C.ink3, marginTop: 3, lineHeight: 17 }}>{opt.body}</Text>
              </View>
            </View>
          </Pressable>
        ))}

        {mode === "offline" && !isRoommate && (
          <>
            <Eyebrow label="Starting balance" />
            <Banner tone="ink" title="Why this matters">
              {`Since ${name.trim() || "they"} won't use the app, tell us what they already owe so the ledger starts correctly — not at zero.`}
            </Banner>
            <View style={{ marginTop: 12 }}>
              <Field
                label="Rent outstanding today"
                value={openingBalance}
                onChangeText={(t) => setOpeningBalance(t.replace(/\D/g, ""))}
                placeholder="0"
                prefix="₹"
                keyboardType="number-pad"
                mono
                hint="Leave at 0 if they're fully paid up."
              />
              <Field
                label="Deposit already received"
                value={openingDeposit}
                onChangeText={(t) => setOpeningDeposit(t.replace(/\D/g, ""))}
                placeholder="0"
                prefix="₹"
                keyboardType="number-pad"
                mono
                hint={depositOk ? undefined : "Can't exceed the deposit target above."}
                hintBad={!depositOk}
              />
            </View>
            <View style={[s.card, { backgroundColor: C.paper }]}>
              <Text style={s.label}>THEIR LEDGER WILL OPEN AT</Text>
              <Text
                style={[
                  s.mono,
                  {
                    fontSize: 22,
                    fontWeight: "500",
                    marginTop: 4,
                    color: Number(openingBalance || 0) > 0 ? C.lac : C.settled,
                  },
                ]}
              >
                {rupees(Number(openingBalance || 0))} outstanding
              </Text>
            </View>
          </>
        )}

        <Btn
          title={
            busy
              ? "Saving…"
              : mode === "invite"
                ? "Create invite link"
                : `Add ${name.trim().split(" ")[0] || "tenant"}`
          }
          icon={mode === "invite" ? "link" : undefined}
          onPress={() => {
            setError(null);
            if (mode === "invite") createInvite.mutate();
            else addOffline.mutate();
          }}
          disabled={!valid || busy}
          style={{ marginTop: 16 }}
        />
        {error && <Text style={[s.hint, s.hintBad, { textAlign: "center", marginTop: 10 }]}>{error}</Text>}
      </ScrollView>
    </SafeAreaView>
  );
}
