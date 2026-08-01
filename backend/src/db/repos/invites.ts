import { randomBytes } from "node:crypto";
import { db, id, nowIso } from "../client.js";
import type { InviteRow, InviteStatus } from "../types.js";

function generateToken(): string {
  // Short, shareable, still unguessable enough for a dev build.
  // Format: RK-XXXX-XXXX
  const part = () => randomBytes(3).toString("hex").toUpperCase().slice(0, 4);
  return `RK-${part()}-${part()}`;
}

export interface CreateInviteInput {
  unitId: string;
  createdBy: string;
  name: string;
  phone: string;
  rentAmount: number;
  depositTarget: number;
  moveInDate: string;
  isPrimaryPayer: boolean;
  expiresInDays: number;
}

export function create(input: CreateInviteInput): InviteRow {
  const expires = new Date();
  expires.setDate(expires.getDate() + input.expiresInDays);

  const row: InviteRow = {
    id: id(),
    token: generateToken(),
    unit_id: input.unitId,
    created_by: input.createdBy,
    name: input.name,
    phone: input.phone,
    rent_amount: input.rentAmount,
    deposit_target: input.depositTarget,
    move_in_date: input.moveInDate,
    is_primary_payer: input.isPrimaryPayer ? 1 : 0,
    status: "pending",
    expires_at: expires.toISOString(),
    accepted_tenancy_id: null,
    created_at: nowIso(),
  };
  db.prepare(
    `INSERT INTO invites (
       id, token, unit_id, created_by, name, phone, rent_amount, deposit_target,
       move_in_date, is_primary_payer, status, expires_at, accepted_tenancy_id, created_at
     ) VALUES (
       @id, @token, @unit_id, @created_by, @name, @phone, @rent_amount, @deposit_target,
       @move_in_date, @is_primary_payer, @status, @expires_at, @accepted_tenancy_id, @created_at
     )`
  ).run({ ...row });
  return row;
}

export function findByToken(token: string): InviteRow | undefined {
  return db.prepare("SELECT * FROM invites WHERE token = ?").get(token) as
    | InviteRow
    | undefined;
}

export function findById(inviteId: string): InviteRow | undefined {
  return db.prepare("SELECT * FROM invites WHERE id = ?").get(inviteId) as
    | InviteRow
    | undefined;
}

export function listPendingByOwner(ownerId: string): InviteRow[] {
  return db
    .prepare(
      `SELECT i.* FROM invites i
       JOIN units u ON u.id = i.unit_id
       JOIN properties p ON p.id = u.property_id
       WHERE p.owner_id = ? AND i.status = 'pending'
       ORDER BY i.created_at DESC`
    )
    .all(ownerId) as unknown as InviteRow[];
}

export function listPendingByPhone(phone: string): InviteRow[] {
  return db
    .prepare("SELECT * FROM invites WHERE phone = ? AND status = 'pending' ORDER BY created_at DESC")
    .all(phone) as unknown as InviteRow[];
}

// A still-live invite for the same person on the same unit. Used to stop an
// owner stacking duplicates — an expired one doesn't count, so a lapsed
// invite can always be reissued.
export function findLivePendingForUnitAndPhone(
  unitId: string,
  phone: string
): InviteRow | undefined {
  return db
    .prepare(
      `SELECT * FROM invites
       WHERE unit_id = ? AND phone = ? AND status = 'pending' AND expires_at > ?
       ORDER BY created_at DESC LIMIT 1`
    )
    .get(unitId, phone, nowIso()) as InviteRow | undefined;
}

export function markAccepted(inviteId: string, tenancyId: string): void {
  db.prepare(
    "UPDATE invites SET status = 'accepted', accepted_tenancy_id = ? WHERE id = ?"
  ).run(tenancyId, inviteId);
}

export function setStatus(inviteId: string, status: InviteStatus): void {
  db.prepare("UPDATE invites SET status = ? WHERE id = ?").run(status, inviteId);
}

export function isExpired(invite: InviteRow): boolean {
  return new Date(invite.expires_at).getTime() < Date.now();
}
