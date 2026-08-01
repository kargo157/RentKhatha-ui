import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));

// A single shared connection is fine here: SQLite handles one writer at a
// time internally, and this app is a single Node process (no clustering).
export function openDb(path: string): DatabaseSync {
  const db = new DatabaseSync(path);
  db.exec("PRAGMA foreign_keys = ON");
  db.exec("PRAGMA journal_mode = WAL");
  const schema = readFileSync(join(__dirname, "schema.sql"), "utf-8");
  db.exec(schema);
  return db;
}

export const db = openDb(process.env.DATABASE_PATH ?? join(__dirname, "../../dev.db"));

// cuid()-style opaque id without pulling in a dependency — good enough for
// a dev build; swap for `cuid2`/`nanoid` in production if you want
// shorter/sortable ids.
export function id(): string {
  return crypto.randomUUID();
}

export function nowIso(): string {
  return new Date().toISOString();
}
