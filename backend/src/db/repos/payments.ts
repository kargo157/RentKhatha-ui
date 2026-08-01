import { db, id, nowIso } from "../client.js";
import type { PaymentRow, PaymentMethod, PaymentType } from "../types.js";

export interface CreatePaymentInput {
  tenancyId: string;
  billId?: string | null;
  type: PaymentType;
  amount: number;
  method: PaymentMethod;
  status: "approved" | "pending_review";
  proofUrl?: string | null;
  note?: string | null;
  recordedBy?: string | null;
}

export function create(input: CreatePaymentInput): PaymentRow {
  const now = nowIso();
  const row: PaymentRow = {
    id: id(),
    tenancy_id: input.tenancyId,
    bill_id: input.billId ?? null,
    type: input.type,
    amount: input.amount,
    method: input.method,
    status: input.status,
    proof_url: input.proofUrl ?? null,
    note: input.note ?? null,
    rejection_note: null,
    recorded_by: input.recordedBy ?? null,
    created_at: now,
    reviewed_at: input.status === "approved" ? now : null,
  };
  db.prepare(
    `INSERT INTO payments (
       id, tenancy_id, bill_id, type, amount, method, status,
       proof_url, note, rejection_note, recorded_by, created_at, reviewed_at
     ) VALUES (
       @id, @tenancy_id, @bill_id, @type, @amount, @method, @status,
       @proof_url, @note, @rejection_note, @recorded_by, @created_at, @reviewed_at
     )`
  ).run({ ...row });
  return row;
}

export function findById(paymentId: string): PaymentRow | undefined {
  return db.prepare("SELECT * FROM payments WHERE id = ?").get(paymentId) as
    | PaymentRow
    | undefined;
}

// created_at only has millisecond resolution, so two payments recorded in quick
// succession can tie and leave the order up to SQLite. rowid increments with
// insertion, which breaks the tie in true chronological order.
export function listByTenancy(tenancyId: string): PaymentRow[] {
  return db
    .prepare("SELECT * FROM payments WHERE tenancy_id = ? ORDER BY created_at DESC, rowid DESC")
    .all(tenancyId) as unknown as PaymentRow[];
}

// Oldest-first, matching the review queue spec (B13): the tenant who has
// been waiting longest surfaces first.
export function listPendingByOwner(ownerId: string): PaymentRow[] {
  return db
    .prepare(
      `SELECT p.* FROM payments p
       JOIN tenancies t ON t.id = p.tenancy_id
       JOIN units u ON u.id = t.unit_id
       JOIN properties pr ON pr.id = u.property_id
       WHERE pr.owner_id = ? AND p.status = 'pending_review'
       ORDER BY p.created_at ASC, p.rowid ASC`
    )
    .all(ownerId) as unknown as PaymentRow[];
}

export function approve(paymentId: string, overrideAmount?: number): PaymentRow {
  const existing = findById(paymentId);
  if (!existing) throw new Error("Payment not found");
  const amount = overrideAmount ?? existing.amount;
  const reviewedAt = nowIso();
  db.prepare(
    "UPDATE payments SET status = 'approved', amount = @amount, reviewed_at = @reviewed_at WHERE id = @id"
  ).run({ id: paymentId, amount, reviewed_at: reviewedAt });
  return { ...existing, status: "approved", amount, reviewed_at: reviewedAt };
}

export function reject(paymentId: string, reason: string): PaymentRow {
  const existing = findById(paymentId);
  if (!existing) throw new Error("Payment not found");
  const reviewedAt = nowIso();
  db.prepare(
    "UPDATE payments SET status = 'rejected', rejection_note = @reason, reviewed_at = @reviewed_at WHERE id = @id"
  ).run({ id: paymentId, reason, reviewed_at: reviewedAt });
  return { ...existing, status: "rejected", rejection_note: reason, reviewed_at: reviewedAt };
}
