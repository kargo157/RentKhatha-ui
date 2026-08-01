import { db, id, nowIso } from "../client.js";
import type { PropertyRow, PropertyType } from "../types.js";

export function create(input: {
  ownerId: string;
  name: string;
  address: string;
  city: string;
  pincode: string;
  type: PropertyType;
}): PropertyRow {
  const row: PropertyRow = {
    id: id(),
    owner_id: input.ownerId,
    name: input.name,
    address: input.address,
    city: input.city,
    pincode: input.pincode,
    type: input.type,
    created_at: nowIso(),
  };
  db.prepare(
    `INSERT INTO properties (id, owner_id, name, address, city, pincode, type, created_at)
     VALUES (@id, @owner_id, @name, @address, @city, @pincode, @type, @created_at)`
  ).run({ ...row });
  return row;
}

export function findById(propertyId: string): PropertyRow | undefined {
  return db.prepare("SELECT * FROM properties WHERE id = ?").get(propertyId) as
    | PropertyRow
    | undefined;
}

export function listByOwner(ownerId: string): PropertyRow[] {
  return db
    .prepare("SELECT * FROM properties WHERE owner_id = ? ORDER BY created_at DESC")
    .all(ownerId) as unknown as PropertyRow[];
}
