import type { ReactNode } from "react";
import {
  View,
  Text,
  Pressable,
  ActivityIndicator,
  TextInput,
  RefreshControl,
  type ViewStyle,
  type StyleProp,
  type ColorValue,
} from "react-native";
import Svg, { Path, Circle, Polyline, Line, Rect, Polygon } from "react-native-svg";
import { C, s, chipStyle } from "../theme";

/* ---------------- Pull to refresh ---------------- */

// On a phone there's no other way to force a refetch, so every screen that
// shows server data needs this. Pass whichever queries the screen renders;
// pulling refetches all of them together.
type Refetchable = { refetch: () => unknown; isRefetching: boolean };

export function pullToRefresh(...queries: Refetchable[]) {
  return (
    <RefreshControl
      refreshing={queries.some((q) => q.isRefetching)}
      onRefresh={() => queries.forEach((q) => void q.refetch())}
      tintColor={C.ink}
      colors={[C.ink]}
    />
  );
}

/* ---------------- Icons ---------------- */

const ICONS: Record<string, (c: string) => ReactNode> = {
  chev: (c) => <Polyline points="9 18 15 12 9 6" stroke={c} strokeWidth={1.9} fill="none" strokeLinecap="round" strokeLinejoin="round" />,
  back: (c) => <Polyline points="15 18 9 12 15 6" stroke={c} strokeWidth={1.9} fill="none" strokeLinecap="round" strokeLinejoin="round" />,
  home: (c) => (
    <>
      <Path d="M3 10.5 12 3l9 7.5" stroke={c} strokeWidth={1.9} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <Path d="M5 9.5V21h14V9.5" stroke={c} strokeWidth={1.9} fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),
  bldg: (c) => (
    <>
      <Rect x={4} y={3} width={16} height={18} rx={2} stroke={c} strokeWidth={1.9} fill="none" />
      <Path d="M9 7h.01M15 7h.01M9 11h.01M15 11h.01M9 15h.01M15 15h.01" stroke={c} strokeWidth={1.9} strokeLinecap="round" fill="none" />
    </>
  ),
  check: (c) => <Polyline points="20 6 9 17 4 12" stroke={c} strokeWidth={2.1} fill="none" strokeLinecap="round" strokeLinejoin="round" />,
  checkc: (c) => (
    <>
      <Circle cx={12} cy={12} r={9} stroke={c} strokeWidth={1.9} fill="none" />
      <Polyline points="8.5 12 11 14.5 15.5 9.5" stroke={c} strokeWidth={1.9} fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),
  gear: (c) => (
    <>
      <Circle cx={12} cy={12} r={3} stroke={c} strokeWidth={1.9} fill="none" />
      <Path
        d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1A1.6 1.6 0 0 0 9 19.4a1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1A1.6 1.6 0 0 0 4.6 9a1.6 1.6 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 1.8.3H9a1.6 1.6 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0-.3 1.8V9a1.6 1.6 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1z"
        stroke={c}
        strokeWidth={1.9}
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </>
  ),
  wallet: (c) => (
    <>
      <Path d="M20 7H5a2 2 0 0 1 0-4h13v4" stroke={c} strokeWidth={1.9} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <Path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1V8a1 1 0 0 0-1-1H5" stroke={c} strokeWidth={1.9} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <Circle cx={16.5} cy={14} r={1.2} fill={c} />
    </>
  ),
  cam: (c) => (
    <>
      <Path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" stroke={c} strokeWidth={1.9} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <Circle cx={12} cy={13} r={4} stroke={c} strokeWidth={1.9} fill="none" />
    </>
  ),
  x: (c) => (
    <>
      <Line x1={18} y1={6} x2={6} y2={18} stroke={c} strokeWidth={1.9} strokeLinecap="round" />
      <Line x1={6} y1={6} x2={18} y2={18} stroke={c} strokeWidth={1.9} strokeLinecap="round" />
    </>
  ),
  info: (c) => (
    <>
      <Circle cx={12} cy={12} r={9} stroke={c} strokeWidth={1.9} fill="none" />
      <Line x1={12} y1={11} x2={12} y2={16} stroke={c} strokeWidth={1.9} strokeLinecap="round" />
      <Line x1={12} y1={8} x2={12} y2={8} stroke={c} strokeWidth={2.2} strokeLinecap="round" />
    </>
  ),
  alert: (c) => (
    <>
      <Path d="M12 3 2 20h20z" stroke={c} strokeWidth={1.9} fill="none" strokeLinejoin="round" />
      <Line x1={12} y1={9} x2={12} y2={14} stroke={c} strokeWidth={1.9} strokeLinecap="round" />
      <Line x1={12} y1={17.5} x2={12} y2={17.5} stroke={c} strokeWidth={2.2} strokeLinecap="round" />
    </>
  ),
  user: (c) => (
    <>
      <Path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" stroke={c} strokeWidth={1.9} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <Circle cx={12} cy={7} r={4} stroke={c} strokeWidth={1.9} fill="none" />
    </>
  ),
  out: (c) => (
    <>
      <Path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" stroke={c} strokeWidth={1.9} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <Polyline points="16 17 21 12 16 7" stroke={c} strokeWidth={1.9} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <Line x1={21} y1={12} x2={9} y2={12} stroke={c} strokeWidth={1.9} strokeLinecap="round" />
    </>
  ),
  spark: (c) => (
    <>
      <Path d="M12 3v4M12 17v4M3 12h4M17 12h4" stroke={c} strokeWidth={1.9} strokeLinecap="round" fill="none" />
      <Path d="M12 8.5 13.4 11l2.6 1-2.6 1-1.4 2.5L10.6 13 8 12l2.6-1z" stroke={c} strokeWidth={1.9} fill="none" strokeLinejoin="round" />
    </>
  ),
  send: (c) => (
    <>
      <Line x1={22} y1={2} x2={11} y2={13} stroke={c} strokeWidth={1.9} strokeLinecap="round" />
      <Polygon points="22 2 15 22 11 13 2 9" stroke={c} strokeWidth={1.9} fill="none" strokeLinejoin="round" />
    </>
  ),
  plus: (c) => (
    <>
      <Line x1={12} y1={5} x2={12} y2={19} stroke={c} strokeWidth={1.9} strokeLinecap="round" />
      <Line x1={5} y1={12} x2={19} y2={12} stroke={c} strokeWidth={1.9} strokeLinecap="round" />
    </>
  ),
  caretDown: (c) => (
    <Polyline points="6 9 12 15 18 9" stroke={c} strokeWidth={1.9} fill="none" strokeLinecap="round" strokeLinejoin="round" />
  ),
  link: (c) => (
    <>
      <Path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7" stroke={c} strokeWidth={1.9} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <Path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7" stroke={c} strokeWidth={1.9} fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),
  bell: (c) => (
    <>
      <Path d="M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" stroke={c} strokeWidth={1.9} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <Path d="M13.7 21a2 2 0 0 1-3.4 0" stroke={c} strokeWidth={1.9} fill="none" strokeLinecap="round" />
    </>
  ),
  hist: (c) => (
    <>
      <Path d="M3 12a9 9 0 1 0 2.6-6.4L3 8" stroke={c} strokeWidth={1.9} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <Polyline points="3 3 3 8 8 8" stroke={c} strokeWidth={1.9} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <Polyline points="12 7 12 12 15.5 14" stroke={c} strokeWidth={1.9} fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),
  rcpt: (c) => (
    <>
      <Path d="M5 3h14v18l-2.3-1.6L14.4 21 12 19.4 9.6 21 7.3 19.4 5 21z" stroke={c} strokeWidth={1.9} fill="none" strokeLinejoin="round" />
      <Path d="M9 8h6M9 12h6" stroke={c} strokeWidth={1.9} strokeLinecap="round" fill="none" />
    </>
  ),
  cal: (c) => (
    <>
      <Rect x={3} y={5} width={18} height={16} rx={2} stroke={c} strokeWidth={1.9} fill="none" />
      <Path d="M3 10h18M8 3v4M16 3v4" stroke={c} strokeWidth={1.9} strokeLinecap="round" fill="none" />
    </>
  ),
  users: (c) => (
    <>
      <Path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" stroke={c} strokeWidth={1.9} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <Circle cx={9} cy={7} r={4} stroke={c} strokeWidth={1.9} fill="none" />
      <Path d="M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8" stroke={c} strokeWidth={1.9} fill="none" strokeLinecap="round" />
    </>
  ),
  arch: (c) => (
    <>
      <Rect x={3} y={4} width={18} height={4} rx={1} stroke={c} strokeWidth={1.9} fill="none" />
      <Path d="M5 8v11a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8" stroke={c} strokeWidth={1.9} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <Line x1={10} y1={12} x2={14} y2={12} stroke={c} strokeWidth={1.9} strokeLinecap="round" />
    </>
  ),
};

export function Icon({ n, size = 17, color = C.ink2 }: { n: string; size?: number; color?: ColorValue }) {
  const render = ICONS[n];
  const stroke = String(color);
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {render ? render(stroke) : null}
    </Svg>
  );
}

/* ---------------- Building blocks ---------------- */

export function Eyebrow({ label, count }: { label: string; count?: number }) {
  return (
    <View style={s.eb}>
      <Text style={s.ebLabel}>{label.toUpperCase()}</Text>
      <View style={s.ebRule} />
      {count !== undefined && <Text style={s.ebCount}>{count}</Text>}
    </View>
  );
}

export function Chip({ kind, children, tiny }: { kind: keyof typeof chipStyle; children: string; tiny?: boolean }) {
  const cs = chipStyle[kind];
  return (
    <View style={[s.chip, tiny && s.chipTiny, { backgroundColor: cs.bg }]}>
      <Text style={[tiny ? s.chipTinyText : s.chipText, { color: cs.fg }]}>{children.toUpperCase()}</Text>
    </View>
  );
}

export function Btn({
  title,
  onPress,
  variant = "solid",
  tone,
  disabled,
  small,
  icon,
  style,
}: {
  title: string;
  onPress?: () => void;
  variant?: "solid" | "ghost";
  tone?: "lac" | "ok";
  disabled?: boolean;
  small?: boolean;
  icon?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const bg = tone === "lac" ? C.lac : tone === "ok" ? C.settled : C.ink;
  const isGhost = variant === "ghost";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      onPress={disabled ? undefined : onPress}
      style={({ pressed }) => [
        s.btn,
        small && s.btnSm,
        isGhost ? s.btnGhost : { backgroundColor: bg },
        disabled && s.btnDisabled,
        pressed && !disabled && { opacity: 0.85 },
        style,
      ]}
    >
      {icon && <Icon n={icon} size={small ? 14 : 17} color={isGhost ? C.ink : "#fff"} />}
      <Text style={[s.btnText, small && s.btnSmText, isGhost && s.btnGhostText]}>{title}</Text>
    </Pressable>
  );
}

export function Banner({ tone, title, children }: { tone: "lac" | "due" | "ok" | "ink"; title?: string; children: string }) {
  const map = {
    lac: { bg: C.lacSoft, fg: "#7C1620", border: C.lacLine, icon: "alert" },
    due: { bg: C.dueSoft, fg: "#7A5008", border: "#EFDCB8", icon: "info" },
    ok: { bg: C.settledSoft, fg: "#1E5540", border: "#C5DFD2", icon: "checkc" },
    ink: { bg: C.paper, fg: C.ink2, border: C.line, icon: "info" },
  }[tone];
  return (
    <View style={[s.bn, { backgroundColor: map.bg, borderColor: map.border }]}>
      <Icon n={map.icon} size={14} color={map.fg} />
      <View style={{ flex: 1 }}>
        {title && <Text style={[s.bnTitle, { color: map.fg }]}>{title}</Text>}
        <Text style={[s.bnBody, { color: map.fg }]}>{children}</Text>
      </View>
    </View>
  );
}

export function Loading() {
  return (
    <View style={{ paddingVertical: 30, alignItems: "center" }} accessibilityLabel="Loading">
      <ActivityIndicator color={C.ink} />
    </View>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <View style={{ marginTop: 14 }}>
      <Banner tone="lac" title="Couldn't load this">
        {message}
      </Banner>
      {onRetry && <Btn title="Try again" variant="ghost" small onPress={onRetry} style={{ marginTop: 9 }} />}
    </View>
  );
}

export function Empty({ icon, title, body, action }: { icon: string; title: string; body: string; action?: ReactNode }) {
  return (
    <View style={s.empty}>
      <View style={s.emptyGlyph}>
        <Icon n={icon} size={26} color={C.ink4} />
      </View>
      <Text style={s.emptyTitle}>{title}</Text>
      <Text style={s.emptyBody}>{body}</Text>
      {action && <View style={{ marginTop: 20 }}>{action}</View>}
    </View>
  );
}

export function Field({
  label,
  value,
  onChangeText,
  placeholder,
  prefix,
  keyboardType,
  maxLength,
  hint,
  hintBad,
  mono,
  secureTextEntry,
  autoFocus,
}: {
  label: string;
  value: string;
  onChangeText: (t: string) => void;
  placeholder?: string;
  prefix?: string;
  keyboardType?: "default" | "number-pad" | "phone-pad";
  maxLength?: number;
  hint?: string;
  hintBad?: boolean;
  mono?: boolean;
  secureTextEntry?: boolean;
  autoFocus?: boolean;
}) {
  return (
    <View style={s.field}>
      <Text style={s.label}>{label.toUpperCase()}</Text>
      <View style={s.inp}>
        {prefix && <Text style={s.inpPre}>{prefix}</Text>}
        <TextInput
          style={[s.inpText, mono && { fontFamily: s.mono.fontFamily }]}
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={C.ink4}
          keyboardType={keyboardType}
          maxLength={maxLength}
          secureTextEntry={secureTextEntry}
          autoFocus={autoFocus}
          accessibilityLabel={label}
        />
      </View>
      {hint && <Text style={[s.hint, hintBad && s.hintBad]}>{hint}</Text>}
    </View>
  );
}
