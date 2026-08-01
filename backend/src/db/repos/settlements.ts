import { db, id, nowIso } from "../client.js";
import type { MoveOutSettlementRow } from "../types.js";

export interface Deduction {
  label: string;
  amount: number;
}

export interface CreateSettlementInput {
  tenancyId: string;
  moveOutDate: string;
  depositHeld: number;
  unpaidRentDeducted: number;
  deductions: Deduction[];
  refundAmount: number;
  settledBy: string;
}

export function create(input: CreateSettlementInput): MoveOutSettlementRow {
  const row: MoveOutSettlementRow = {
    id: id(),
    tenancy_id: input.tenancyId,
    move_out_date: input.moveOutDate,
    deposit_held: input.depositHeld,
    unpaid_rent_deducted: input.unpaidRentDeducted,
    deductions_json: JSON.stringify(input.deductions),
    refund_amount: input.refundAmount,
    settled_by: input.settledBy,
    created_at: nowIso(),
  };
  db.prepare(
    `INSERT INTO move_out_settlements (
       id, tenancy_id, move_out_date, deposit_held, unpaid_rent_deducted,
       deductions_json, refund_amount, settled_by, created_at
     ) VALUES (
       @id, @tenancy_id, @move_out_date, @deposit_held, @unpaid_rent_deducted,
       @deductions_json, @refund_amount, @settled_by, @created_at
     )`
  ).run({ ...row });
  return row;
}

export function findByTenancy(tenancyId: string): MoveOutSettlementRow | undefined {
  return db
    .prepare("SELECT * FROM move_out_settlements WHERE tenancy_id = ?")
    .get(tenancyId) as MoveOutSettlementRow | undefined;
}
