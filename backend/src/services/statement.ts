import { db } from "../db/client.js";
import type { PaymentRow } from "../db/types.js";

// A month-by-month statement built by walking approved rent payments over the
// tenant's charges oldest-first. The app's ledger is a single running balance,
// so this allocation is *derived* rather than stored: it recomputes from bills
// and payments on every read, which keeps it correct when an owner edits a past
// bill (B6 allows that) or a screenshot payment is approved or rejected later.

export interface Allocation {
  /** null on the opening-balance row, which predates any billed month. */
  month: string | null;
  label: string;
  amount: number;
}

export interface StatementPayment {
  id: string;
  amount: number;
  type: "rent" | "deposit";
  method: PaymentRow["method"];
  status: PaymentRow["status"];
  note: string | null;
  createdAt: string;
  /** How this payment was split across outstanding charges, oldest first. */
  allocations: Allocation[];
  /** Left over after every charge was cleared — becomes advance credit. */
  creditAdded: number;
  /** Total still owed across all charges immediately after this payment. */
  balanceAfter: number;
}

export interface StatementMonth {
  month: string | null;
  label: string;
  due: number;
  paid: number;
  outstanding: number;
  /** Which payments contributed to this month, and how much of each. */
  paidBy: { paymentId: string; amount: number; createdAt: string }[];
}

export interface Statement {
  months: StatementMonth[];
  payments: StatementPayment[];
  totalDue: number;
  totalPaid: number;
  totalOutstanding: number;
  /** Paid beyond everything owed; auto-applies to the next bill generated. */
  credit: number;
}

interface Charge {
  month: string | null;
  label: string;
  due: number;
  remaining: number;
  paidBy: { paymentId: string; amount: number; createdAt: string }[];
}

function monthLabel(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString("en-IN", { month: "long", year: "numeric" });
}

export function buildStatement(tenancyId: string): Statement {
  const tenancy = db
    .prepare("SELECT opening_balance FROM tenancies WHERE id = ?")
    .get(tenancyId) as { opening_balance: number } | undefined;
  if (!tenancy) throw new Error(`Tenancy ${tenancyId} not found`);

  const bills = db
    .prepare("SELECT id, month, total_amount FROM bills WHERE tenancy_id = ? ORDER BY month ASC")
    .all(tenancyId) as unknown as Array<{ id: string; month: string; total_amount: number }>;

  // Oldest first — that ordering *is* the carry-forward rule.
  const charges: Charge[] = [];
  if (tenancy.opening_balance > 0) {
    charges.push({
      month: null,
      label: "Brought forward",
      due: tenancy.opening_balance,
      remaining: tenancy.opening_balance,
      paidBy: [],
    });
  }
  for (const b of bills) {
    charges.push({
      month: b.month,
      label: monthLabel(b.month),
      due: b.total_amount,
      remaining: b.total_amount,
      paidBy: [],
    });
  }

  // rowid breaks ties when two payments share a millisecond timestamp.
  const payments = db
    .prepare(
      `SELECT * FROM payments
       WHERE tenancy_id = ? AND type = 'rent' AND status = 'approved'
       ORDER BY created_at ASC, rowid ASC`
    )
    .all(tenancyId) as unknown as PaymentRow[];

  const totalDue = charges.reduce((sum, c) => sum + c.due, 0);
  let cumulativeApplied = 0;
  let credit = 0;

  // `balanceAfter` is a chronological replay, not a slice of today's totals: a
  // charge only counts once the statement has reached it, so a payment made in
  // February is never shown as owing March's rent. `reached` is the high-water
  // mark of charges the waterfall has consumed so far.
  //
  // Known limit: if two months are billed back-to-back before any payment
  // arrives, a payment covering only the first shows the balance as of that
  // charge. The month table below still reports the second month outstanding.
  let reached = -1;
  let billedSoFar = 0;

  const statementPayments: StatementPayment[] = payments.map((p) => {
    let left = p.amount;
    const allocations: Allocation[] = [];

    // Fill the oldest unpaid charge first, then spill into the next.
    for (let i = 0; i < charges.length; i++) {
      const c = charges[i]!;
      if (left <= 0) break;
      if (c.remaining <= 0) continue;
      const applied = Math.min(left, c.remaining);
      c.remaining -= applied;
      c.paidBy.push({ paymentId: p.id, amount: applied, createdAt: p.created_at });
      left -= applied;
      allocations.push({ month: c.month, label: c.label, amount: applied });
      if (i > reached) {
        // Bring every charge up to this one onto the statement.
        for (let j = reached + 1; j <= i; j++) billedSoFar += charges[j]!.due;
        reached = i;
      }
    }

    cumulativeApplied += p.amount - left;
    credit += left;

    return {
      id: p.id,
      amount: p.amount,
      type: p.type,
      method: p.method,
      status: p.status,
      note: p.note,
      createdAt: p.created_at,
      allocations,
      creditAdded: left,
      balanceAfter: Math.max(0, billedSoFar - cumulativeApplied),
    };
  });

  const months: StatementMonth[] = charges.map((c) => ({
    month: c.month,
    label: c.label,
    due: c.due,
    paid: c.due - c.remaining,
    outstanding: c.remaining,
    paidBy: c.paidBy,
  }));

  return {
    months,
    payments: statementPayments,
    totalDue,
    totalPaid: cumulativeApplied,
    totalOutstanding: Math.max(0, totalDue - cumulativeApplied),
    credit,
  };
}
