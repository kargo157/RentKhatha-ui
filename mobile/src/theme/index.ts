import { StyleSheet, Platform } from "react-native";

// Same token values as the HTML mockups and the web build. The one hard
// rule carries over unchanged: `lac` only ever means money owed — never a
// brand accent, never a destructive-action colour.
export const C = {
  ink: "#16233A",
  ink2: "#3C4A63",
  ink3: "#6B7890",
  ink4: "#9AA5B8",
  lac: "#B3202E",
  lacSoft: "#FBEDEE",
  lacLine: "#E8C9CC",
  paper: "#F7F4EF",
  paper2: "#EFEAE2",
  card: "#FFFFFF",
  settled: "#2F7A5B",
  settledSoft: "#E7F2EC",
  due: "#B0740F",
  dueSoft: "#FBF1DF",
  line: "#E3DDD3",
  line2: "#F0ECE4",
} as const;

// On native, system fonts. Web picks up the Google Fonts loaded by Expo's
// HTML shell. Monospace is what makes rupee figures align down a column
// like ledger entries — worth keeping platform-correct.
export const F = {
  display: Platform.select({ web: "Bricolage Grotesque, system-ui", default: "System" })!,
  body: Platform.select({ web: "Public Sans, system-ui", default: "System" })!,
  mono: Platform.select({ web: "IBM Plex Mono, monospace", ios: "Menlo", android: "monospace", default: "monospace" })!,
};

export const s = StyleSheet.create({
  // ---------- shell ----------
  screen: { flex: 1, backgroundColor: C.card },
  scroll: { paddingHorizontal: 18, paddingBottom: 28 },

  centerCol: { flex: 1, justifyContent: "center", paddingHorizontal: 22 },

  // ---------- app bar ----------
  ab: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 18, paddingTop: 8, paddingBottom: 14 },
  abRule: { borderBottomWidth: 1, borderBottomColor: C.line2, marginBottom: 14 },
  abTitle: { fontFamily: F.display, fontWeight: "700", fontSize: 19, letterSpacing: -0.5, color: C.ink, flex: 1 },
  abSub: { fontSize: 11.5, color: C.ink3, fontWeight: "500", marginTop: -1 },
  iconBtn: { width: 32, height: 32, borderRadius: 8, alignItems: "center", justifyContent: "center" },
  backBtn: { borderWidth: 1, borderColor: C.line, backgroundColor: C.card },

  // ---------- eyebrow (signature lac hairline) ----------
  eb: { flexDirection: "row", alignItems: "center", gap: 9, marginTop: 22, marginBottom: 10 },
  ebLabel: { fontSize: 10, fontWeight: "800", letterSpacing: 1.5, color: C.ink4 },
  ebRule: { flex: 1, height: 1, backgroundColor: C.lacLine },
  ebCount: { fontFamily: F.mono, fontSize: 10, color: C.lac, fontWeight: "600" },

  // ---------- cards ----------
  card: { backgroundColor: C.card, borderWidth: 1, borderColor: C.line, borderRadius: 14, padding: 14 },
  cardRows: { backgroundColor: C.card, borderWidth: 1, borderColor: C.line, borderRadius: 14, paddingHorizontal: 14 },
  gap: { marginTop: 9 },

  // ---------- hero ----------
  hero: { borderRadius: 14, paddingHorizontal: 16, paddingTop: 17, paddingBottom: 15, backgroundColor: C.ink, overflow: "hidden" },
  heroStripe: { position: "absolute", left: 0, top: 0, bottom: 0, width: 4, backgroundColor: C.lac },
  heroLabel: { fontSize: 10, fontWeight: "800", letterSpacing: 1.4, color: "rgba(255,255,255,0.5)" },
  heroFig: { fontFamily: F.mono, fontSize: 36, fontWeight: "500", letterSpacing: -1.4, color: "#fff", marginTop: 6 },
  heroSub: { fontSize: 12, color: "rgba(255,255,255,0.62)", marginTop: 4 },

  kpis: { flexDirection: "row", gap: 9, marginTop: 9 },
  kpi: { flex: 1, backgroundColor: C.card, borderWidth: 1, borderColor: C.line, borderRadius: 9, paddingHorizontal: 12, paddingVertical: 11 },
  kpiLabel: { fontSize: 9.5, fontWeight: "800", letterSpacing: 1.1, color: C.ink4 },
  kpiFig: { fontFamily: F.mono, fontSize: 19, fontWeight: "500", letterSpacing: -0.6, marginTop: 4, color: C.ink },

  bar: { height: 6, borderRadius: 99, backgroundColor: C.paper2, overflow: "hidden", marginTop: 9 },
  barOnInk: { backgroundColor: "rgba(255,255,255,0.18)" },
  barFill: { height: "100%", borderRadius: 99, backgroundColor: C.settled },
  barLabels: { flexDirection: "row", justifyContent: "space-between", marginTop: 6 },
  barLabelText: { fontSize: 10.5, color: C.ink3, fontWeight: "600" },

  // ---------- rows ----------
  row: { flexDirection: "row", alignItems: "center", gap: 11, paddingVertical: 11, borderBottomWidth: 1, borderBottomColor: C.line2 },
  rowLast: { borderBottomWidth: 0 },
  av: { width: 34, height: 34, borderRadius: 9, alignItems: "center", justifyContent: "center", backgroundColor: C.paper2 },
  avText: { fontFamily: F.display, fontWeight: "700", fontSize: 13, color: C.ink2 },
  tx: { flex: 1, minWidth: 0 },
  txTitle: { fontSize: 13.5, fontWeight: "600", letterSpacing: -0.1, color: C.ink },
  txSub: { fontSize: 11.5, color: C.ink3, marginTop: 1 },
  rt: { alignItems: "flex-end" },
  amt: { fontFamily: F.mono, fontSize: 14, fontWeight: "500", letterSpacing: -0.3, color: C.ink },
  amtSub: { fontSize: 10.5, color: C.ink4, marginTop: 1 },

  // ---------- chips ----------
  chip: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 99, alignSelf: "flex-start" },
  chipText: { fontSize: 10, fontWeight: "800", letterSpacing: 0.6 },
  chipTiny: { paddingHorizontal: 5, paddingVertical: 1 },
  chipTinyText: { fontSize: 8.5, fontWeight: "800", letterSpacing: 0.4 },

  // ---------- buttons ----------
  btn: { height: 46, borderRadius: 11, backgroundColor: C.ink, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 7 },
  btnText: { color: "#fff", fontWeight: "700", fontSize: 14.5, letterSpacing: -0.15 },
  btnGhost: { backgroundColor: C.card, borderWidth: 1.4, borderColor: C.line },
  btnGhostText: { color: C.ink },
  btnSm: { height: 37, borderRadius: 9 },
  btnSmText: { fontSize: 13 },
  btnDisabled: { opacity: 0.45 },
  btnRow: { flexDirection: "row", gap: 9, marginTop: 11 },

  // ---------- fields ----------
  field: { marginBottom: 12 },
  label: { fontSize: 10.5, fontWeight: "800", letterSpacing: 1.1, color: C.ink4, marginBottom: 5 },
  inp: {
    height: 44,
    borderWidth: 1.4,
    borderColor: C.line,
    borderRadius: 10,
    paddingHorizontal: 12,
    backgroundColor: C.card,
    flexDirection: "row",
    alignItems: "center",
  },
  inpFocus: { borderColor: C.ink },
  inpText: { flex: 1, fontSize: 14.5, fontWeight: "500", color: C.ink, padding: 0 },
  inpPre: { color: C.ink4, marginRight: 7, fontSize: 14.5 },
  hint: { fontSize: 11, color: C.ink3, marginTop: 5 },
  hintBad: { color: C.lac, fontWeight: "600" },

  seg: { flexDirection: "row", gap: 6 },
  segBtn: { flex: 1, height: 42, borderWidth: 1.4, borderColor: C.line, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: C.card },
  segBtnOn: { borderColor: C.ink, backgroundColor: C.ink },
  segText: { fontSize: 13, fontWeight: "600", color: C.ink3 },
  segTextOn: { color: "#fff" },

  // ---------- ledger table ----------
  lg: { borderWidth: 1, borderColor: C.line, borderRadius: 9, overflow: "hidden" },
  lr: { flexDirection: "row", alignItems: "center", paddingHorizontal: 12, paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: C.line2 },
  lrLast: { borderBottomWidth: 0 },
  lrHead: { backgroundColor: C.paper },
  lrTotal: { backgroundColor: C.paper },
  lrLabel: { flex: 1, fontSize: 12.5, color: C.ink },
  lrHeadLabel: { fontSize: 9.5, fontWeight: "800", letterSpacing: 1.1, color: C.ink4 },
  lrValue: { fontFamily: F.mono, fontSize: 12.5, fontWeight: "500", letterSpacing: -0.3, color: C.ink },
  lrTotalValue: { fontSize: 14.5, fontWeight: "600" },

  // ---------- banners ----------
  bn: { borderRadius: 9, padding: 12, flexDirection: "row", gap: 9, alignItems: "flex-start", borderWidth: 1 },
  bnTitle: { fontSize: 12.5, fontWeight: "700", marginBottom: 2 },
  bnBody: { fontSize: 12, lineHeight: 17 },

  // ---------- empty ----------
  empty: { alignItems: "center", paddingVertical: 56, paddingHorizontal: 20 },
  emptyGlyph: { width: 56, height: 56, borderRadius: 15, backgroundColor: C.paper2, alignItems: "center", justifyContent: "center", marginBottom: 15 },
  emptyTitle: { fontFamily: F.display, fontWeight: "700", fontSize: 16, letterSpacing: -0.3, color: C.ink },
  emptyBody: { fontSize: 12.5, color: C.ink3, marginTop: 5, textAlign: "center", lineHeight: 18, maxWidth: 260 },

  skel: { backgroundColor: C.paper2, borderRadius: 9 },

  divider: { height: 1, backgroundColor: C.line2, marginVertical: 13 },

  displayLg: { fontFamily: F.display, fontWeight: "800", fontSize: 30, letterSpacing: -1, color: C.ink },
  displayMd: { fontFamily: F.display, fontWeight: "800", fontSize: 26, letterSpacing: -0.9, color: C.ink },
  bodyText: { fontSize: 14, color: C.ink3, lineHeight: 21 },
  mono: { fontFamily: F.mono },
});

// Chip colour pairs, kept as a lookup so status colours stay consistent
// everywhere rather than being retyped per screen.
export const chipStyle = {
  paid: { bg: C.settledSoft, fg: C.settled },
  due: { bg: C.dueSoft, fg: C.due },
  over: { bg: C.lacSoft, fg: C.lac },
  neut: { bg: C.paper2, fg: C.ink2 },
  dark: { bg: C.ink, fg: "#fff" },
} as const;
