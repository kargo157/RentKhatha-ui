import { db, id, nowIso } from "../client.js";
import type { UnitRow } from "../types.js";

export function create(propertyId: string, label: string): UnitRow {
  const row: UnitRow = {
    id: id(),
    property_id: propertyId,
    label,
    created_at: nowIso(),
  };
  db.prepare(
    `INSERT INTO units (id, property_id, label, created_at)
     VALUES (@id, @property_id, @label, @created_at)`
  ).run({ ...row });
  return row;
}

export function createMany(propertyId: string, labels: string[]): UnitRow[] {
  return labels.map((label) => create(propertyId, label));
}

export function findById(unitId: string): UnitRow | undefined {
  return db.prepare("SELECT * FROM units WHERE id = ?").get(unitId) as UnitRow | undefined;
}

export function listByProperty(propertyId: string): UnitRow[] {
  return db
    .prepare("SELECT * FROM units WHERE property_id = ? ORDER BY label ASC")
    .all(propertyId) as unknown as UnitRow[];
}

export function existsWithLabel(propertyId: string, label: string): boolean {
  const row = db
    .prepare("SELECT 1 FROM units WHERE property_id = ? AND label = ?")
    .get(propertyId, label);
  return row !== undefined;
}
