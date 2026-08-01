-- RentKhata schema (SQLite, via Node's built-in node:sqlite).
-- Swapping to Postgres for production means: same shape, translated to a
-- Postgres migration, behind the same repos/*.ts functions. Nothing above
-- the db/ layer needs to change.

CREATE TABLE IF NOT EXISTS users (
  id         TEXT PRIMARY KEY,
  phone      TEXT NOT NULL UNIQUE,
  name       TEXT NOT NULL,
  email      TEXT,
  role       TEXT NOT NULL CHECK (role IN ('owner', 'tenant')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS properties (
  id         TEXT PRIMARY KEY,
  owner_id   TEXT NOT NULL REFERENCES users(id),
  name       TEXT NOT NULL,
  address    TEXT NOT NULL,
  city       TEXT NOT NULL,
  pincode    TEXT NOT NULL,
  type       TEXT NOT NULL CHECK (type IN ('standalone', 'building')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS units (
  id          TEXT PRIMARY KEY,
  property_id TEXT NOT NULL REFERENCES properties(id),
  label       TEXT NOT NULL,
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (property_id, label)
);

-- One tenancy = one occupancy of a unit. user_id is NULL for offline
-- tenants (no app account) — name/phone are always stored directly so an
-- offline tenant is addressable without a User row.
CREATE TABLE IF NOT EXISTS tenancies (
  id                       TEXT PRIMARY KEY,
  unit_id                  TEXT NOT NULL REFERENCES units(id),
  user_id                  TEXT REFERENCES users(id),
  name                     TEXT NOT NULL,
  phone                    TEXT NOT NULL,
  is_offline               INTEGER NOT NULL DEFAULT 0 CHECK (is_offline IN (0, 1)),
  is_primary_payer         INTEGER NOT NULL DEFAULT 1 CHECK (is_primary_payer IN (0, 1)),
  rent_amount              INTEGER NOT NULL CHECK (rent_amount >= 0),
  deposit_target           INTEGER NOT NULL DEFAULT 0 CHECK (deposit_target >= 0),
  opening_balance          INTEGER NOT NULL DEFAULT 0,
  opening_deposit          INTEGER NOT NULL DEFAULT 0,
  move_in_date             TEXT NOT NULL,
  move_out_date            TEXT,
  requested_move_out_date  TEXT,
  status                   TEXT NOT NULL DEFAULT 'active'
                              CHECK (status IN ('active', 'moveout_requested', 'archived')),
  created_at               TEXT NOT NULL DEFAULT (datetime('now'))
);

-- An owner-created invitation for a specific unit, with the terms fixed at
-- creation time (rent, deposit target, move-in date). Accepting it (via
-- token) is what actually creates the Tenancy row.
CREATE TABLE IF NOT EXISTS invites (
  id                TEXT PRIMARY KEY,
  token             TEXT NOT NULL UNIQUE,
  unit_id           TEXT NOT NULL REFERENCES units(id),
  created_by        TEXT NOT NULL REFERENCES users(id),
  name              TEXT NOT NULL,
  phone             TEXT NOT NULL,
  rent_amount       INTEGER NOT NULL CHECK (rent_amount >= 0),
  deposit_target    INTEGER NOT NULL DEFAULT 0,
  move_in_date      TEXT NOT NULL,
  is_primary_payer  INTEGER NOT NULL DEFAULT 1 CHECK (is_primary_payer IN (0, 1)),
  status            TEXT NOT NULL DEFAULT 'pending'
                       CHECK (status IN ('pending', 'accepted', 'revoked')),
  expires_at        TEXT NOT NULL,
  accepted_tenancy_id TEXT,
  created_at        TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_invites_unit ON invites(unit_id);

-- One row per building per month of shared-charge input, kept even after
-- bills are generated so "why was the divisor 8 and not 6" stays answerable.
CREATE TABLE IF NOT EXISTS monthly_charges (
  id             TEXT PRIMARY KEY,
  property_id    TEXT NOT NULL REFERENCES properties(id),
  month          TEXT NOT NULL,
  water_bill     INTEGER NOT NULL DEFAULT 0,
  cleaning_bill  INTEGER NOT NULL DEFAULT 0,
  other_label    TEXT,
  other_amount   INTEGER NOT NULL DEFAULT 0,
  occupied_units INTEGER NOT NULL,
  created_at     TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (property_id, month)
);

CREATE TABLE IF NOT EXISTS bills (
  id             TEXT PRIMARY KEY,
  tenancy_id     TEXT NOT NULL REFERENCES tenancies(id),
  month          TEXT NOT NULL,
  rent_amount    INTEGER NOT NULL,
  water_share    INTEGER NOT NULL DEFAULT 0,
  cleaning_share INTEGER NOT NULL DEFAULT 0,
  other_charges  INTEGER NOT NULL DEFAULT 0,
  total_amount   INTEGER NOT NULL,
  created_at     TEXT NOT NULL DEFAULT (datetime('now')),
  edited_at      TEXT,
  UNIQUE (tenancy_id, month)
);

CREATE TABLE IF NOT EXISTS bill_edits (
  id         TEXT PRIMARY KEY,
  bill_id    TEXT NOT NULL REFERENCES bills(id),
  field      TEXT NOT NULL,
  old_value  INTEGER NOT NULL,
  new_value  INTEGER NOT NULL,
  edited_by  TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS payments (
  id             TEXT PRIMARY KEY,
  tenancy_id     TEXT NOT NULL REFERENCES tenancies(id),
  bill_id        TEXT REFERENCES bills(id),
  type           TEXT NOT NULL CHECK (type IN ('rent', 'deposit')),
  amount         INTEGER NOT NULL CHECK (amount > 0),
  method         TEXT NOT NULL CHECK (method IN ('razorpay', 'screenshot', 'manual')),
  status         TEXT NOT NULL DEFAULT 'approved'
                   CHECK (status IN ('pending_review', 'approved', 'rejected')),
  proof_url      TEXT,
  note           TEXT,
  rejection_note TEXT,
  recorded_by    TEXT,
  created_at     TEXT NOT NULL DEFAULT (datetime('now')),
  reviewed_at    TEXT
);

CREATE INDEX IF NOT EXISTS idx_properties_owner ON properties(owner_id);
CREATE INDEX IF NOT EXISTS idx_units_property ON units(property_id);
CREATE INDEX IF NOT EXISTS idx_tenancies_unit ON tenancies(unit_id);
CREATE INDEX IF NOT EXISTS idx_tenancies_user ON tenancies(user_id);
CREATE INDEX IF NOT EXISTS idx_bills_tenancy ON bills(tenancy_id);
-- The itemized statement generated when a tenancy is settled at move-out.
-- Kept forever (never deleted) so a past tenant's deductions remain
-- reconstructable if there's ever a dispute.
CREATE TABLE IF NOT EXISTS move_out_settlements (
  id                   TEXT PRIMARY KEY,
  tenancy_id           TEXT NOT NULL UNIQUE REFERENCES tenancies(id),
  move_out_date        TEXT NOT NULL,
  deposit_held         INTEGER NOT NULL,
  unpaid_rent_deducted INTEGER NOT NULL,
  deductions_json       TEXT NOT NULL, -- JSON array of {label, amount}
  refund_amount        INTEGER NOT NULL,
  settled_by           TEXT NOT NULL REFERENCES users(id),
  created_at           TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_payments_tenancy ON payments(tenancy_id);
CREATE INDEX IF NOT EXISTS idx_payments_status ON payments(status);
