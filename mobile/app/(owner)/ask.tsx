import { useEffect, useRef } from "react";
import { View, Text, ScrollView, Pressable, KeyboardAvoidingView, Platform, TextInput } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useQuery } from "@tanstack/react-query";
import { useAiChat } from "../../src/hooks/useAiChat";
import { api } from "../../src/lib/api";
import { Icon, Eyebrow, Banner, Empty, ErrorState } from "../../src/components/ui";
import { C, s } from "../../src/theme";

const SUGGESTIONS = [
  "Who hasn't paid this month?",
  "How much have I collected?",
  "Draft a reminder for my most overdue tenant",
];

export default function AskKhata() {
  const [chatState, chatActions] = useAiChat();
  const scrollRef = useRef<ScrollView>(null);

  const status = useQuery({
    queryKey: ["ai-status"],
    queryFn: () => api.get<{ configured: boolean }>("/ai/status"),
  });

  useEffect(() => {
    scrollRef.current?.scrollToEnd({ animated: true });
  }, [chatState.messages, chatState.streaming]);

  return (
    <SafeAreaView style={s.screen} edges={["top"]}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <View style={[s.ab, s.abRule]}>
          <View style={{ flex: 1 }}>
            <Text style={s.abTitle}>Ask your khata</Text>
            <Text style={s.abSub}>Answers from your real numbers</Text>
          </View>
        </View>

        <ScrollView ref={scrollRef} contentContainerStyle={s.scroll}>
          {status.data && !status.data.configured && (
            <Banner tone="due" title="Assistant not connected">
              Set ANTHROPIC_API_KEY in the backend's .env to enable it. Everything else in the app works without it.
            </Banner>
          )}

          {chatState.messages.length === 0 && (
            <>
              <Empty
                icon="spark"
                title="Ask about your portfolio"
                body="It reads your actual tenants, bills and balances — it can't see any other owner's data."
              />
              <Eyebrow label="Try" />
              {SUGGESTIONS.map((q, i) => (
                <Pressable
                  key={q}
                  accessibilityRole="button"
                  style={({ pressed }) => [s.card, i > 0 && s.gap, pressed && { opacity: 0.8 }]}
                  onPress={() => chatActions.setInput(q)}
                >
                  <Text style={{ fontSize: 13.5, fontWeight: "600", color: C.ink }}>{q}</Text>
                </Pressable>
              ))}
            </>
          )}

          {chatState.messages.map((m, i) => (
            <View key={i} style={{ marginTop: 10, alignItems: m.role === "user" ? "flex-end" : "flex-start" }}>
              <View
                style={{
                  maxWidth: "86%",
                  paddingHorizontal: 13,
                  paddingVertical: 10,
                  borderRadius: 14,
                  backgroundColor: m.role === "user" ? C.ink : C.paper,
                  borderWidth: m.role === "user" ? 0 : 1,
                  borderColor: C.line,
                }}
              >
                <Text style={{ fontSize: 13.5, lineHeight: 20, color: m.role === "user" ? "#fff" : C.ink }}>
                  {m.content || (chatState.streaming ? "…" : "")}
                </Text>
              </View>
            </View>
          ))}

          {chatState.error && <ErrorState message={chatState.error} />}
        </ScrollView>

        <View style={{ flexDirection: "row", gap: 8, paddingHorizontal: 18, paddingVertical: 12, borderTopWidth: 1, borderTopColor: C.line2 }}>
          <View style={[s.inp, { flex: 1 }]}>
            <TextInput
              style={s.inpText}
              value={chatState.input}
              onChangeText={chatActions.setInput}
              placeholder={
                status.data && !status.data.configured
                  ? "Assistant isn't connected yet"
                  : "Ask about rent, tenants, balances…"
              }
              placeholderTextColor={C.ink4}
              editable={!chatState.streaming && status.data?.configured !== false}
              onSubmitEditing={chatActions.send}
              accessibilityLabel="Your question"
            />
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Send"
            style={({ pressed }) => [
              { width: 46, height: 44, borderRadius: 11, backgroundColor: C.ink, alignItems: "center", justifyContent: "center" },
              (!chatState.input.trim() || chatState.streaming || status.data?.configured === false) && s.btnDisabled,
              pressed && { opacity: 0.85 },
            ]}
            onPress={chatActions.send}
            disabled={!chatState.input.trim() || chatState.streaming || status.data?.configured === false}
          >
            <Icon n="send" color="#fff" />
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
