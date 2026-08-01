import { db } from "../db/client.js";

export interface TenancyLedger {
  rentBalance: number; // positive = owed to the owner
  depositCollected: number;
  depositTarget: number;
  depositRemaining: number;
}

// Single running balance, matching the spec decision made for RentKhata:
// no line-item allocation between rent and shared charges — one number,
// reduced by whatever gets approved against it. Bills and payments tables
// are empty until Features 4 and 6 land; until then this correctly reduces
// to just the opening balance captured at tenancy creation.
export function computeLedger(tenancyId: string): TenancyLedger {
  const tenancy = db
    .prepare("SELECT opening_balance, opening_deposit, deposit_target FROM tenancies WHERE id = ?")
    .get(tenancyId) as
    | { opening_balance: number; opening_deposit: number; deposit_target: number }
    | undefined;

  if (!tenancy) {
    throw new Error(`Tenancy ${tenancyId} not found`);
  }

  const billedTotal = (
    db
      .prepare("SELECT COALESCE(SUM(total_amount), 0) as total FROM bills WHERE tenancy_id = ?")
      .get(tenancyId) as { total: number }
  ).total;

  const rentPaid = (
    db
      .prepare(
        "SELECT COALESCE(SUM(amount), 0) as total FROM payments WHERE tenancy_id = ? AND type = 'rent' AND status = 'approved'"
      )
      .get(tenancyId) as { total: number }
  ).total;

  const depositPaid = (
    db
      .prepare(
        "SELECT COALESCE(SUM(amount), 0) as total FROM payments WHERE tenancy_id = ? AND type = 'deposit' AND status = 'approved'"
      )
      .get(tenancyId) as { total: number }
  ).total;

  const depositCollected = tenancy.opening_deposit + depositPaid;

  return {
    rentBalance: tenancy.opening_balance + billedTotal - rentPaid,
    depositCollected,
    depositTarget: tenancy.deposit_target,
    depositRemaining: Math.max(0, tenancy.deposit_target - depositCollected),
  };
}
