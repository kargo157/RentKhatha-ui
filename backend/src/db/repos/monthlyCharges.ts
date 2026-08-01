import { db, id, nowIso } from "../client.js";
import type { MonthlyChargeRow } from "../types.js";

export interface UpsertMonthlyChargeInput {
  propertyId: string;
  month: string;
  waterBill: number;
  cleaningBill: number;
  otherLabel: string | null;
  otherAmount: number;
  occupiedUnits: number;
}

export function upsert(input: UpsertMonthlyChargeInput): MonthlyChargeRow {
  const existing = findByPropertyMonth(input.propertyId, input.month);
  if (existing) {
    const updated: MonthlyChargeRow = {
      ...existing,
      water_bill: input.waterBill,
      cleaning_bill: input.cleaningBill,
      other_label: input.otherLabel,
      other_amount: input.otherAmount,
      occupied_units: input.occupiedUnits,
    };
    db.prepare(
      `UPDATE monthly_charges
       SET water_bill = @water_bill, cleaning_bill = @cleaning_bill,
           other_label = @other_label, other_amount = @other_amount,
           occupied_units = @occupied_units
       WHERE id = @id`
    ).run({
      id: updated.id,
      water_bill: updated.water_bill,
      cleaning_bill: updated.cleaning_bill,
      other_label: updated.other_label,
      other_amount: updated.other_amount,
      occupied_units: updated.occupied_units,
    });
    return updated;
  }

  const row: MonthlyChargeRow = {
    id: id(),
    property_id: input.propertyId,
    month: input.month,
    water_bill: input.waterBill,
    cleaning_bill: input.cleaningBill,
    other_label: input.otherLabel,
    other_amount: input.otherAmount,
    occupied_units: input.occupiedUnits,
    created_at: nowIso(),
  };
  db.prepare(
    `INSERT INTO monthly_charges (
       id, property_id, month, water_bill, cleaning_bill, other_label,
       other_amount, occupied_units, created_at
     ) VALUES (
       @id, @property_id, @month, @water_bill, @cleaning_bill, @other_label,
       @other_amount, @occupied_units, @created_at
     )`
  ).run({ ...row });
  return row;
}

export function findByPropertyMonth(propertyId: string, month: string): MonthlyChargeRow | undefined {
  return db
    .prepare("SELECT * FROM monthly_charges WHERE property_id = ? AND month = ?")
    .get(propertyId, month) as MonthlyChargeRow | undefined;
}
