import { db, id, nowIso } from "../client.js";
import type { TenancyRow, TenancyStatus } from "../types.js";

export interface CreateTenancyInput {
  unitId: string;
  userId: string | null;
  name: string;
  phone: string;
  isOffline: boolean;
  isPrimaryPayer: boolean;
  rentAmount: number;
  depositTarget: number;
  openingBalance: number;
  openingDeposit: number;
  moveInDate: string;
}

export function create(input: CreateTenancyInput): TenancyRow {
  const row: TenancyRow = {
    id: id(),
    unit_id: input.unitId,
    user_id: input.userId,
    name: input.name,
    phone: input.phone,
    is_offline: input.isOffline ? 1 : 0,
    is_primary_payer: input.isPrimaryPayer ? 1 : 0,
    rent_amount: input.rentAmount,
    deposit_target: input.depositTarget,
    opening_balance: input.openingBalance,
    opening_deposit: input.openingDeposit,
    move_in_date: input.moveInDate,
    move_out_date: null,
    requested_move_out_date: null,
    status: "active",
    created_at: nowIso(),
  };
  db.prepare(
    `INSERT INTO tenancies (
       id, unit_id, user_id, name, phone, is_offline, is_primary_payer,
       rent_amount, deposit_target, opening_balance, opening_deposit,
       move_in_date, move_out_date, requested_move_out_date, status, created_at
     ) VALUES (
       @id, @unit_id, @user_id, @name, @phone, @is_offline, @is_primary_payer,
       @rent_amount, @deposit_target, @opening_balance, @opening_deposit,
       @move_in_date, @move_out_date, @requested_move_out_date, @status, @created_at
     )`
  ).run({ ...row });
  return row;
}

export function findById(tenancyId: string): TenancyRow | undefined {
  return db.prepare("SELECT * FROM tenancies WHERE id = ?").get(tenancyId) as
    | TenancyRow
    | undefined;
}

export function listByUnit(unitId: string): TenancyRow[] {
  return db
    .prepare("SELECT * FROM tenancies WHERE unit_id = ? ORDER BY created_at DESC")
    .all(unitId) as unknown as TenancyRow[];
}

export function activeByUnit(unitId: string): TenancyRow | undefined {
  return db
    .prepare("SELECT * FROM tenancies WHERE unit_id = ? AND status != 'archived' ORDER BY created_at DESC LIMIT 1")
    .get(unitId) as TenancyRow | undefined;
}

// All non-archived tenancies on a unit — a unit can have more than one at a
// time (a primary payer plus one or more roommates).
export function listActiveByUnit(unitId: string): TenancyRow[] {
  return db
    .prepare("SELECT * FROM tenancies WHERE unit_id = ? AND status != 'archived' ORDER BY created_at ASC")
    .all(unitId) as unknown as TenancyRow[];
}

// All active tenancies across every unit belonging to a property — this IS
// the "occupied units" set that the monthly-charge split divides by.
export function listActiveByProperty(propertyId: string): TenancyRow[] {
  return db
    .prepare(
      `SELECT t.* FROM tenancies t
       JOIN units u ON u.id = t.unit_id
       WHERE u.property_id = ? AND t.status != 'archived'
       ORDER BY u.label ASC`
    )
    .all(propertyId) as unknown as TenancyRow[];
}

// Every tenancy belonging to a signed-in tenant, newest first. Archived ones
// are included — a past tenant keeps read-only access to their own history.
export function listByUser(userId: string): TenancyRow[] {
  return db
    .prepare("SELECT * FROM tenancies WHERE user_id = ? ORDER BY created_at DESC")
    .all(userId) as unknown as TenancyRow[];
}

export function listArchivedByOwner(ownerId: string): TenancyRow[] {
  return db
    .prepare(
      `SELECT t.* FROM tenancies t
       JOIN units u ON u.id = t.unit_id
       JOIN properties p ON p.id = u.property_id
       WHERE p.owner_id = ? AND t.status = 'archived'
       ORDER BY t.move_out_date DESC`
    )
    .all(ownerId) as unknown as TenancyRow[];
}

export function attachUser(tenancyId: string, userId: string): void {
  db.prepare("UPDATE tenancies SET user_id = ? WHERE id = ?").run(userId, tenancyId);
}

export interface UpdateTenancyInput {
  name?: string;
  phone?: string;
  rentAmount?: number;
  depositTarget?: number;
  moveInDate?: string;
  isPrimaryPayer?: boolean;
  openingBalance?: number;
  openingDeposit?: number;
}

// Partial update of the agreed terms. Only the columns actually supplied are
// touched, so an owner correcting one field can't blank out the rest.
export function update(tenancyId: string, input: UpdateTenancyInput): void {
  const sets: string[] = [];
  const values: (string | number)[] = [];

  const push = (col: string, v: string | number) => {
    sets.push(`${col} = ?`);
    values.push(v);
  };

  if (input.name !== undefined) push("name", input.name);
  if (input.phone !== undefined) push("phone", input.phone);
  if (input.rentAmount !== undefined) push("rent_amount", input.rentAmount);
  if (input.depositTarget !== undefined) push("deposit_target", input.depositTarget);
  if (input.moveInDate !== undefined) push("move_in_date", input.moveInDate);
  if (input.isPrimaryPayer !== undefined) push("is_primary_payer", input.isPrimaryPayer ? 1 : 0);
  if (input.openingBalance !== undefined) push("opening_balance", input.openingBalance);
  if (input.openingDeposit !== undefined) push("opening_deposit", input.openingDeposit);

  if (sets.length === 0) return;
  values.push(tenancyId);
  db.prepare(`UPDATE tenancies SET ${sets.join(", ")} WHERE id = ?`).run(...values);
}

export function setStatus(tenancyId: string, status: TenancyStatus): void {
  db.prepare("UPDATE tenancies SET status = ? WHERE id = ?").run(status, tenancyId);
}

export function setRequestedMoveOut(tenancyId: string, date: string | null): void {
  db.prepare("UPDATE tenancies SET requested_move_out_date = ?, status = ? WHERE id = ?").run(
    date,
    date ? "moveout_requested" : "active",
    tenancyId
  );
}

export function finalizeMoveOut(tenancyId: string, moveOutDate: string): void {
  db.prepare(
    "UPDATE tenancies SET status = 'archived', move_out_date = ?, requested_move_out_date = NULL WHERE id = ?"
  ).run(moveOutDate, tenancyId);
}
