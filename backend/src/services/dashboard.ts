import { db } from "../db/client.js";
import { computeLedger } from "./ledger.js";
import * as tenancies from "../db/repos/tenancies.js";

const RENT_DUE_DAY = 5; // fixed across all tenants, per spec

export interface DashboardTenantLine {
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
  overdue: DashboardTenantLine[];
  awaiting: DashboardTenantLine[];
  properties: PropertySummary[];
}

// Rent due dates are a civil-calendar concept (the 5th of the month, as the
// owner and tenant see it on their phones), not a UTC one — so every
// month/day comparison in this file, including the SQL below, deliberately
// uses local time. `pay.created_at` is stored in UTC (nowIso()), so the
// 'localtime' modifier on strftime is required for it to agree with this
// function's local Date getters; dropping it re-buckets payments by UTC
// month, which silently disagrees near the day boundary in any timezone
// ahead of UTC (e.g. reports 0 collected in IST from 18:30 onward).
function isPastDueDate(month: string): boolean {
  const now = new Date();
  const [y, m] = month.split("-").map(Number);
  const isCurrentMonth = now.getFullYear() === y && now.getMonth() + 1 === m;
  const isPastMonth = now.getFullYear() > y || (now.getFullYear() === y && now.getMonth() + 1 > m);
  if (isPastMonth) return true;
  if (isCurrentMonth) return now.getDate() > RENT_DUE_DAY;
  return false;
}

export function getDashboard(ownerId: string, month: string): Dashboard {
  const propertyRows = db
    .prepare("SELECT id, name FROM properties WHERE owner_id = ?")
    .all(ownerId) as Array<{ id: string; name: string }>;

  const expected = (
    db
      .prepare(
        `SELECT COALESCE(SUM(b.total_amount), 0) as total
         FROM bills b
         JOIN tenancies t ON t.id = b.tenancy_id
         JOIN units u ON u.id = t.unit_id
         JOIN properties p ON p.id = u.property_id
         WHERE p.owner_id = ? AND b.month = ?`
      )
      .get(ownerId, month) as { total: number }
  ).total;

  const collected = (
    db
      .prepare(
        `SELECT COALESCE(SUM(pay.amount), 0) as total
         FROM payments pay
         JOIN tenancies t ON t.id = pay.tenancy_id
         JOIN units u ON u.id = t.unit_id
         JOIN properties p ON p.id = u.property_id
         WHERE p.owner_id = ? AND pay.status = 'approved' AND pay.type = 'rent'
           AND strftime('%Y-%m', pay.created_at, 'localtime') = ?`
      )
      .get(ownerId, month) as { total: number }
  ).total;

  const pendingReviewCount = (
    db
      .prepare(
        `SELECT COUNT(*) as n
         FROM payments pay
         JOIN tenancies t ON t.id = pay.tenancy_id
         JOIN units u ON u.id = t.unit_id
         JOIN properties p ON p.id = u.property_id
         WHERE p.owner_id = ? AND pay.status = 'pending_review'`
      )
      .get(ownerId) as { n: number }
  ).n;

  const overdue: DashboardTenantLine[] = [];
  const awaiting: DashboardTenantLine[] = [];
  const propertySummaries = new Map<string, PropertySummary>();

  for (const prop of propertyRows) {
    const units = db
      .prepare("SELECT id, label FROM units WHERE property_id = ?")
      .all(prop.id) as Array<{ id: string; label: string }>;

    const summary: PropertySummary = {
      propertyId: prop.id,
      name: prop.name,
      unitCount: units.length,
      occupiedCount: 0,
      collected: 0,
      outstanding: 0,
    };

    const activeTenancies = tenancies.listActiveByProperty(prop.id).filter((t) => t.is_primary_payer === 1);
    summary.occupiedCount = activeTenancies.length;

    for (const t of activeTenancies) {
      const unit = units.find((u) => u.id === t.unit_id);
      const ledger = computeLedger(t.id);
      summary.outstanding += Math.max(0, ledger.rentBalance);

      const line: DashboardTenantLine = {
        tenancyId: t.id,
        name: t.name,
        isOffline: t.is_offline === 1,
        propertyName: prop.name,
        unitLabel: unit?.label ?? "?",
        rentBalance: ledger.rentBalance,
        bucket: ledger.rentBalance <= 0 ? "settled" : isPastDueDate(month) ? "overdue" : "awaiting",
      };
      if (line.bucket === "overdue") overdue.push(line);
      else if (line.bucket === "awaiting") awaiting.push(line);
    }

    const propCollected = (
      db
        .prepare(
          `SELECT COALESCE(SUM(pay.amount), 0) as total
           FROM payments pay
           JOIN tenancies t ON t.id = pay.tenancy_id
           JOIN units u ON u.id = t.unit_id
           WHERE u.property_id = ? AND pay.status = 'approved' AND pay.type = 'rent'
             AND strftime('%Y-%m', pay.created_at, 'localtime') = ?`
        )
        .get(prop.id, month) as { total: number }
    ).total;
    summary.collected = propCollected;

    propertySummaries.set(prop.id, summary);
  }

  // Outstanding is the sum of what tenants actually owe right now — the
  // same figure the overdue/awaiting rows and the per-property summaries
  // show. Deliberately NOT `expected - collected`: that only counts this
  // month's bills, so a tenant carrying an opening balance (an existing
  // tenant imported into the app) would be missing from the headline while
  // still appearing in the list below it.
  const outstanding =
    overdue.reduce((sum, t) => sum + t.rentBalance, 0) + awaiting.reduce((sum, t) => sum + t.rentBalance, 0);

  return {
    month,
    expected,
    collected,
    outstanding,
    pendingReviewCount,
    overdue: overdue.sort((a, b) => b.rentBalance - a.rentBalance),
    awaiting: awaiting.sort((a, b) => b.rentBalance - a.rentBalance),
    properties: Array.from(propertySummaries.values()),
  };
}
