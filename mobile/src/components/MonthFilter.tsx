import { useState } from "react";
import { View, Text, Pressable, Modal } from "react-native";
import { monthLabel, currentMonth } from "../lib/api";
import { Icon } from "./ui";
import { C, F } from "../theme";

const MONTH_ABBR = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function parseMonth(month: string): { year: number; m: number } {
  const [year, m] = month.split("-").map(Number);
  return { year, m };
}

function fmt(year: number, m: number): string {
  return `${year}-${String(m).padStart(2, "0")}`;
}

/**
 * Shared month filter — step one month at a time with the arrows, or tap the
 * label to jump straight to any month/year. Used identically by the
 * dashboard and the monthly-charges screen so "which month am I looking at"
 * is one interaction, not two different ones that happen to look alike.
 */
export function MonthFilter({ month, onChange }: { month: string; onChange: (month: string) => void }) {
  const [open, setOpen] = useState(false);
  const current = parseMonth(month);
  const [pickerYear, setPickerYear] = useState(current.year);

  function step(delta: number) {
    const d = new Date(current.year, current.m - 1 + delta, 1);
    onChange(fmt(d.getFullYear(), d.getMonth() + 1));
  }

  function openPicker() {
    setPickerYear(current.year);
    setOpen(true);
  }

  return (
    <>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          alignSelf: "flex-start",
          borderWidth: 1.4,
          borderColor: C.line,
          borderRadius: 99,
          paddingVertical: 3,
          paddingHorizontal: 3,
        }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Previous month"
          hitSlop={6}
          style={({ pressed }) => [
            { width: 28, height: 28, borderRadius: 99, alignItems: "center", justifyContent: "center" },
            pressed && { backgroundColor: C.paper2 },
          ]}
          onPress={() => step(-1)}
        >
          <Icon n="back" size={13} />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Choose month"
          onPress={openPicker}
          style={({ pressed }) => [
            { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 8, height: 28 },
            pressed && { opacity: 0.6 },
          ]}
        >
          <Text style={{ fontFamily: F.display, fontWeight: "700", fontSize: 15, letterSpacing: -0.2, color: C.ink }}>
            {monthLabel(month)}
          </Text>
          <Icon n="caretDown" size={11} color={C.ink3} />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Next month"
          hitSlop={6}
          style={({ pressed }) => [
            { width: 28, height: 28, borderRadius: 99, alignItems: "center", justifyContent: "center" },
            pressed && { backgroundColor: C.paper2 },
          ]}
          onPress={() => step(1)}
        >
          <Icon n="chev" size={13} />
        </Pressable>
      </View>

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        {/* No accessibilityRole="button" here — this backdrop contains real
            buttons (year steppers, month grid), and a <button> can't nest
            another <button> in the DOM react-native-web renders to. */}
        <Pressable
          accessibilityLabel="Close"
          style={{
            flex: 1,
            backgroundColor: "rgba(22,35,58,0.45)",
            justifyContent: "center",
            alignItems: "center",
            padding: 24,
          }}
          onPress={() => setOpen(false)}
        >
          {/* Swallow taps so they don't bubble to the backdrop and close the picker. */}
          <Pressable onPress={() => {}} style={{ width: "100%", maxWidth: 340 }}>
            <View style={{ backgroundColor: C.card, borderRadius: 18, padding: 18 }}>
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  marginBottom: 14,
                }}
              >
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Previous year"
                  hitSlop={8}
                  style={{ width: 32, height: 32, alignItems: "center", justifyContent: "center" }}
                  onPress={() => setPickerYear((y) => y - 1)}
                >
                  <Icon n="back" size={14} />
                </Pressable>
                <Text style={{ fontFamily: F.display, fontWeight: "800", fontSize: 18, color: C.ink }}>
                  {pickerYear}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Next year"
                  hitSlop={8}
                  style={{ width: 32, height: 32, alignItems: "center", justifyContent: "center" }}
                  onPress={() => setPickerYear((y) => y + 1)}
                >
                  <Icon n="chev" size={14} />
                </Pressable>
              </View>

              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: "3.5%" }}>
                {MONTH_ABBR.map((label, i) => {
                  const m = i + 1;
                  const selected = pickerYear === current.year && m === current.m;
                  return (
                    <Pressable
                      key={label}
                      accessibilityRole="button"
                      accessibilityLabel={`${label} ${pickerYear}`}
                      onPress={() => {
                        onChange(fmt(pickerYear, m));
                        setOpen(false);
                      }}
                      style={({ pressed }) => [
                        {
                          width: "31%",
                          marginBottom: 8,
                          paddingVertical: 11,
                          borderRadius: 10,
                          alignItems: "center",
                          borderWidth: 1.4,
                          borderColor: selected ? C.ink : C.line,
                          backgroundColor: selected ? C.ink : C.card,
                        },
                        pressed && !selected && { backgroundColor: C.paper2 },
                      ]}
                    >
                      <Text style={{ fontSize: 13, fontWeight: "700", color: selected ? "#fff" : C.ink2 }}>
                        {label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  onChange(currentMonth());
                  setOpen(false);
                }}
                style={({ pressed }) => [
                  { marginTop: 8, alignItems: "center", paddingVertical: 10, borderRadius: 10 },
                  pressed && { backgroundColor: C.paper2 },
                ]}
              >
                <Text style={{ fontSize: 13, fontWeight: "700", color: C.lac }}>Jump to this month</Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}
