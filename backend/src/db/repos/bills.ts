import { db, id, nowIso } from "../client.js";
import type { BillRow, BillEditRow } from "../types.js";

export interface BillFields {
  rentAmount: number;
  waterShare: number;
  cleaningShare: number;
  otherCharges: number;
}

export interface UpsertBillResult {
  bill: BillRow;
  wasEdit: boolean;
  edits: BillEditRow[];
}

const FIELD_MAP: Record<keyof BillFields, keyof BillRow> = {
  rentAmount: "rent_amount",
  waterShare: "water_share",
  cleaningShare: "cleaning_share",
  otherCharges: "other_charges",
};

// Creates the bill for tenancy+month if it doesn't exist, or updates it in
// place if it does — recording a BillEdit row (with an old->new delta) for
// every field that actually changed. This is what backs B6's edit-guard and
// B11's edit-history view: editing a sent bill is allowed, but never silent.
export function upsertForTenancyMonth(
  tenancyId: string,
  month: string,
  fields: BillFields,
  editedBy: string
): UpsertBillResult {
  const total = fields.rentAmount + fields.waterShare + fields.cleaningShare + fields.otherCharges;
  const existing = db
    .prepare("SELECT * FROM bills WHERE tenancy_id = ? AND month = ?")
    .get(tenancyId, month) as BillRow | undefined;

  if (!existing) {
    const row: BillRow = {
      id: id(),
      tenancy_id: tenancyId,
      month,
      rent_amount: fields.rentAmount,
      water_share: fields.waterShare,
      cleaning_share: fields.cleaningShare,
      other_charges: fields.otherCharges,
      total_amount: total,
      created_at: nowIso(),
      edited_at: null,
    };
    db.prepare(
      `INSERT INTO bills (
         id, tenancy_id, month, rent_amount, water_share, cleaning_share,
         other_charges, total_amount, created_at, edited_at
       ) VALUES (
         @id, @tenancy_id, @month, @rent_amount, @water_share, @cleaning_share,
         @other_charges, @total_amount, @created_at, @edited_at
       )`
    ).run({ ...row });
    return { bill: row, wasEdit: false, edits: [] };
  }

  const edits: BillEditRow[] = [];
  (Object.keys(FIELD_MAP) as Array<keyof BillFields>).forEach((key) => {
    const dbField = FIELD_MAP[key];
    const oldValue = existing[dbField] as number;
    const newValue = fields[key];
    if (oldValue !== newValue) {
      const editRow: BillEditRow = {
        id: id(),
        bill_id: existing.id,
        field: dbField,
        old_value: oldValue,
        new_value: newValue,
        edited_by: editedBy,
        created_at: nowIso(),
      };
      db.prepare(
        `INSERT INTO bill_edits (id, bill_id, field, old_value, new_value, edited_by, created_at)
         VALUES (@id, @bill_id, @field, @old_value, @new_value, @edited_by, @created_at)`
      ).run({ ...editRow });
      edits.push(editRow);
    }
  });

  const updated: BillRow = {
    ...existing,
    rent_amount: fields.rentAmount,
    water_share: fields.waterShare,
    cleaning_share: fields.cleaningShare,
    other_charges: fields.otherCharges,
    total_amount: total,
    edited_at: edits.length > 0 ? nowIso() : existing.edited_at,
  };
  if (edits.length > 0) {
    db.prepare(
      `UPDATE bills
       SET rent_amount = @rent_amount, water_share = @water_share,
           cleaning_share = @cleaning_share, other_charges = @other_charges,
           total_amount = @total_amount, edited_at = @edited_at
       WHERE id = @id`
    ).run({
      id: updated.id,
      rent_amount: updated.rent_amount,
      water_share: updated.water_share,
      cleaning_share: updated.cleaning_share,
      other_charges: updated.other_charges,
      total_amount: updated.total_amount,
      edited_at: updated.edited_at,
    });
  }

  return { bill: updated, wasEdit: edits.length > 0, edits };
}

export function findById(billId: string): BillRow | undefined {
  return db.prepare("SELECT * FROM bills WHERE id = ?").get(billId) as BillRow | undefined;
}

export function listByTenancy(tenancyId: string): BillRow[] {
  return db
    .prepare("SELECT * FROM bills WHERE tenancy_id = ? ORDER BY month DESC")
    .all(tenancyId) as unknown as BillRow[];
}

export function listEditsByBill(billId: string): BillEditRow[] {
  return db
    .prepare("SELECT * FROM bill_edits WHERE bill_id = ? ORDER BY created_at DESC")
    .all(billId) as unknown as BillEditRow[];
}
