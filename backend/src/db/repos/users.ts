import { db, id, nowIso } from "../client.js";
import type { Role, UserRow } from "../types.js";

export function findByPhone(phone: string): UserRow | undefined {
  return db.prepare("SELECT * FROM users WHERE phone = ?").get(phone) as
    | UserRow
    | undefined;
}

export function findById(userId: string): UserRow | undefined {
  return db.prepare("SELECT * FROM users WHERE id = ?").get(userId) as
    | UserRow
    | undefined;
}

export function create(input: {
  phone: string;
  name: string;
  role: Role;
  email?: string;
}): UserRow {
  const row: UserRow = {
    id: id(),
    phone: input.phone,
    name: input.name,
    email: input.email ?? null,
    role: input.role,
    created_at: nowIso(),
  };
  db.prepare(
    `INSERT INTO users (id, phone, name, email, role, created_at)
     VALUES (@id, @phone, @name, @email, @role, @created_at)`
  ).run({ ...row });
  return row;
}
