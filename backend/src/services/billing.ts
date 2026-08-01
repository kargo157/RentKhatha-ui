import { db } from "../db/client.js";
import * as bills from "../db/repos/bills.js";
import type { TenancyRow } from "../db/types.js";

export function monthBounds(month: string): { start: string; end: string } {
  const [y, m] = month.split("-").map(Number);
  const start = `${month}-01`;
  const lastDay = new Date(y, m, 0).getDate(); // day 0 of next month = last day of this month
  const end = `${month}-${String(lastDay).padStart(2, "0")}`;
  return { start, end };
}

export interface OccupiedUnit {
  unitId: string;
  unitLabel: string;
  tenancyId: string;
  tenantName: string;
  rentAmount: number;
}

// A unit counts as occupied for a month if its primary tenancy overlaps the
// month at all — including a tenant who moved out mid-month. This is the
// spec decision from the conversation: no proration, a unit occupied any
// day of the month takes a full share of that month's shared charges.
// Only the primary-payer tenancy represents "the" occupant of a unit;
// roommates share the unit but don't create a second billable occupancy.
export function occupiedUnitsForMonth(propertyId: string, month: string): OccupiedUnit[] {
  const { start, end } = monthBounds(month);
  const rows = db
    .prepare(
      `SELECT t.id as tenancy_id, t.name, t.rent_amount, u.id as unit_id, u.label
       FROM tenancies t
       JOIN units u ON u.id = t.unit_id
       WHERE u.property_id = ?
         AND t.is_primary_payer = 1
         AND t.move_in_date <= ?
         AND (t.move_out_date IS NULL OR t.move_out_date >= ?)
       ORDER BY u.label ASC`
    )
    .all(propertyId, end, start) as unknown as Array<{
    tenancy_id: string;
    name: string;
    rent_amount: number;
    unit_id: string;
    label: string;
  }>;

  return rows.map((r) => ({
    unitId: r.unit_id,
    unitLabel: r.label,
    tenancyId: r.tenancy_id,
    tenantName: r.name,
    rentAmount: r.rent_amount,
  }));
}

// Splits `total` rupees across `count` units as evenly as possible with NO
// rupee lost or invented: each unit gets floor(total/count), and the
// remainder (always < count) is distributed one rupee at a time to the
// first `remainder` units in the given (label-sorted) order. Deterministic,
// so re-running the split for the same inputs always gives the same result.
export function splitAmount(total: number, count: number): number[] {
  if (count <= 0) return [];
  const base = Math.floor(total / count);
  const remainder = total - base * count;
  return Array.from({ length: count }, (_, i) => base + (i < remainder ? 1 : 0));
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
  waterPerUnit: number; // base share shown as the headline "each unit pays"
  lines: ChargePreviewLine[];
  grandTotal: number;
}

export function previewSplit(
  propertyId: string,
  month: string,
  waterBill: number,
  cleaningBill: number,
  otherAmount: number
): ChargePreview {
  const occupied = occupiedUnitsForMonth(propertyId, month);
  const waterShares = splitAmount(waterBill, occupied.length);
  const cleaningShares = splitAmount(cleaningBill, occupied.length);
  const otherShares = splitAmount(otherAmount, occupied.length);

  const lines: ChargePreviewLine[] = occupied.map((u, i) => {
    const waterShare = waterShares[i] ?? 0;
    const cleaningShare = cleaningShares[i] ?? 0;
    const otherShare = otherShares[i] ?? 0;
    return {
      unitId: u.unitId,
      unitLabel: u.unitLabel,
      tenantName: u.tenantName,
      rentAmount: u.rentAmount,
      waterShare,
      cleaningShare,
      otherShare,
      total: u.rentAmount + waterShare + cleaningShare + otherShare,
    };
  });

  return {
    occupiedUnitCount: occupied.length,
    waterPerUnit: occupied.length > 0 ? Math.floor((waterBill + cleaningBill + otherAmount) / occupied.length) : 0,
    lines,
    grandTotal: lines.reduce((sum, l) => sum + l.total, 0),
  };
}

export interface GenerateResult {
  billsCreated: number;
  billsUpdated: number;
  occupiedUnitCount: number;
  bills: Array<{ tenancyId: string; unitLabel: string; billId: string; total: number; wasEdit: boolean }>;
}

export function generateBills(
  propertyId: string,
  month: string,
  waterBill: number,
  cleaningBill: number,
  otherAmount: number,
  editedBy: string
): GenerateResult {
  const occupied = occupiedUnitsForMonth(propertyId, month);
  const waterShares = splitAmount(waterBill, occupied.length);
  const cleaningShares = splitAmount(cleaningBill, occupied.length);
  const otherShares = splitAmount(otherAmount, occupied.length);

  let created = 0;
  let updated = 0;

  const results = occupied.map((u, i) => {
    const { bill, wasEdit } = bills.upsertForTenancyMonth(
      u.tenancyId,
      month,
      {
        rentAmount: u.rentAmount,
        waterShare: waterShares[i] ?? 0,
        cleaningShare: cleaningShares[i] ?? 0,
        otherCharges: otherShares[i] ?? 0,
      },
      editedBy
    );
    if (wasEdit) updated += 1;
    else created += 1;
    return { tenancyId: bill.tenancy_id, unitLabel: u.unitLabel, billId: bill.id, total: bill.total_amount, wasEdit };
  });

  return { billsCreated: created, billsUpdated: updated, occupiedUnitCount: occupied.length, bills: results };
}

export function tenancyById(tenancyId: string): TenancyRow | undefined {
  return db.prepare("SELECT * FROM tenancies WHERE id = ?").get(tenancyId) as TenancyRow | undefined;
}
