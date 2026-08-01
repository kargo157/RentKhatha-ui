import { Platform } from "react-native";

// Token storage. SecureStore is the right home for a JWT on device
// (Keychain / EncryptedSharedPreferences), but it doesn't exist on web —
// so web falls back to localStorage behind the same async interface.
const KEY = "rentkhata.token";

let cachedToken: string | null = null;

export async function loadToken(): Promise<string | null> {
  if (cachedToken !== null) return cachedToken;
  try {
    if (Platform.OS === "web") {
      cachedToken = globalThis.localStorage?.getItem(KEY) ?? null;
    } else {
      const SecureStore = await import("expo-secure-store");
      cachedToken = await SecureStore.getItemAsync(KEY);
    }
  } catch {
    cachedToken = null;
  }
  return cachedToken;
}

export async function saveToken(token: string): Promise<void> {
  cachedToken = token;
  try {
    if (Platform.OS === "web") {
      globalThis.localStorage?.setItem(KEY, token);
    } else {
      const SecureStore = await import("expo-secure-store");
      await SecureStore.setItemAsync(KEY, token);
    }
  } catch {
    /* keep the in-memory copy either way */
  }
}

export async function clearToken(): Promise<void> {
  cachedToken = null;
  try {
    if (Platform.OS === "web") {
      globalThis.localStorage?.removeItem(KEY);
    } else {
      const SecureStore = await import("expo-secure-store");
      await SecureStore.deleteItemAsync(KEY);
    }
  } catch {
    /* nothing else to do */
  }
}

// Where the API lives. On a device, localhost means the phone itself, so a
// LAN IP (or a tunnel) is required — set EXPO_PUBLIC_API_URL to point at
// the machine running the backend.
export const API_BASE = process.env.EXPO_PUBLIC_API_URL ?? "http://localhost:4000";

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
    this.name = "ApiError";
  }
}

async function req<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = await loadToken();
  const res = await fetch(`${API_BASE}/api${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init.headers ?? {}),
    },
  });

  if (res.status === 401) {
    await clearToken();
    throw new ApiError(401, "Your session has expired. Sign in again.");
  }

  const text = await res.text();
  const body = text ? JSON.parse(text) : null;
  if (!res.ok) throw new ApiError(res.status, body?.error ?? `Request failed (${res.status})`);
  return body as T;
}

export const api = {
  get: <T>(path: string) => req<T>(path),
  post: <T>(path: string, data?: unknown) => req<T>(path, { method: "POST", body: JSON.stringify(data ?? {}) }),
  patch: <T>(path: string, data?: unknown) => req<T>(path, { method: "PATCH", body: JSON.stringify(data ?? {}) }),
};

// ---------- shared types ----------

export type Role = "owner" | "tenant";

export interface Me {
  id: string;
  name: string;
  phone: string;
  role: Role;
  email: string | null;
}

export interface Ledger {
  rentBalance: number;
  depositCollected: number;
  depositTarget: number;
  depositRemaining: number;
}

export interface DashboardLine {
  tenancyId: string;
  name: string;
  isOffline: boolean;
  propertyName: string;
  unitLabel: string;
  rentBalance: number;
  bucket: "overdue" | "awaiting" | "settled";
}

export interface PropertySummary {
  propertyId: string;
  name: string;
  unitCount: number;
  occupiedCount: number;
  collected: number;
  outstanding: number;
}

export interface Dashboard {
  month: string;
  expected: number;
  collected: number;
  outstanding: number;
  pendingReviewCount: number;
  overdue: DashboardLine[];
  awaiting: DashboardLine[];
  properties: PropertySummary[];
}

export interface Property {
  id: string;
  name: string;
  address: string;
  city: string;
  pincode: string;
  type: "standalone" | "building";
  unitCount?: number;
}

export interface Tenancy {
  id: string;
  unit_id: string;
  user_id: string | null;
  name: string;
  phone: string;
  is_offline: 0 | 1;
  is_primary_payer: 0 | 1;
  rent_amount: number;
  deposit_target: number;
  // What the ledger opened at on day one — rent already owed, deposit already
  // in hand. Everything since is bills and payments on top of these.
  opening_balance: number;
  opening_deposit: number;
  move_in_date: string;
  move_out_date: string | null;
  requested_move_out_date: string | null;
  status: "active" | "moveout_requested" | "archived";
}

export interface TenantDetail {
  tenancy: Tenancy;
  unit: { id: string; label: string } | null;
  property: { id: string; name: string } | null;
  ledger: Ledger;
}

export interface TenantLine {
  id: string;
  name: string;
  unitLabel: string | null;
  is_offline: 0 | 1;
  ledger: Ledger;
}

export interface Bill {
  id: string;
  month: string;
  rent_amount: number;
  water_share: number;
  cleaning_share: number;
  other_charges: number;
  total_amount: number;
}

// What the tenant app sees for its own tenancy — GET /me/tenancies
export interface MyTenancy {
  tenancy: Tenancy;
  unit: { id: string; label: string } | null;
  property: { id: string; name: string; city: string } | null;
  ownerName: string | null;
  ownerPhone: string | null;
  ledger: Ledger;
}

export interface Invite {
  id: string;
  token: string;
  name: string;
  phone: string;
  rent_amount: number;
  deposit_target: number;
  move_in_date: string;
  status: "pending" | "accepted" | "revoked";
  expires_at: string;
  unitLabel?: string | null;
  expired?: boolean;
  // Only sent by the tenant-facing GET /pending-invites — a tenant needs to
  // know which place and which owner an invite is actually for.
  propertyName?: string | null;
  ownerName?: string | null;
}

export interface UnitLine {
  id: string;
  label: string;
}

export interface ChargePreviewLine {
  unitId: string;
  unitLabel: string;
  tenantName: string;
  rentAmount: number;
  waterShare: number;
  cleaningShare: number;
  otherShare: number;
  total: number;
}

export interface ChargePreview {
  occupiedUnitCount: number;
  waterPerUnit: number;
  lines: ChargePreviewLine[];
  grandTotal: number;
}

// A previously saved monthly-charges entry — GET /properties/:id/monthly-charges/:month
export interface MonthlyCharge {
  id: string;
  property_id: string;
  month: string;
  water_bill: number;
  cleaning_bill: number;
  other_label: string | null;
  other_amount: number;
  occupied_units: number;
}

export interface Payment {
  id: string;
  type: "rent" | "deposit";
  amount: number;
  method: "razorpay" | "screenshot" | "manual";
  status: "pending_review" | "approved" | "rejected";
  note: string | null;
  created_at: string;
}

// ---------- month-by-month statement (carry-forward allocation) ----------

export interface Allocation {
  month: string | null;
  label: string;
  amount: number;
}

export interface StatementPayment {
  id: string;
  amount: number;
  type: "rent" | "deposit";
  method: Payment["method"];
  status: Payment["status"];
  note: string | null;
  createdAt: string;
  allocations: Allocation[];
  creditAdded: number;
  balanceAfter: number;
}

export interface StatementMonth {
  month: string | null;
  label: string;
  due: number;
  paid: number;
  outstanding: number;
  paidBy: { paymentId: string; amount: number; createdAt: string }[];
}

export interface Statement {
  tenancy: { id: string; name: string; rentAmount: number };
  unit: { id: string; label: string } | null;
  property: { id: string; name: string } | null;
  months: StatementMonth[];
  payments: StatementPayment[];
  totalDue: number;
  totalPaid: number;
  totalOutstanding: number;
  credit: number;
}

export interface PaymentDetail {
  payment: Payment & {
    proof_url: string | null;
    rejection_note: string | null;
    reviewed_at: string | null;
    tenancy_id: string;
  };
  tenancy: { id: string; name: string };
  unit: { id: string; label: string } | null;
  property: { id: string; name: string } | null;
  allocations: Allocation[];
  creditAdded: number;
  balanceAfter: number | null;
  totalOutstanding: number;
}

export interface ReviewItem extends Payment {
  tenantName: string | null;
  unitLabel: string | null;
}

// ---------- formatting ----------

export function rupees(n: number): string {
  return `₹${n.toLocaleString("en-IN")}`;
}

export function monthLabel(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString("en-IN", { month: "long", year: "numeric" });
}

export function currentMonth(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

export function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export function initials(name: string): string {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("");
}
