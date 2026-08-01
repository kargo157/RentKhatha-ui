import { Router } from "express";
import { z } from "zod";
import * as properties from "../db/repos/properties.js";
import * as units from "../db/repos/units.js";
import * as tenancies from "../db/repos/tenancies.js";
import * as invites from "../db/repos/invites.js";
import * as users from "../db/repos/users.js";
import { computeLedger } from "../services/ledger.js";
import { buildStatement } from "../services/statement.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import type { Request, Response } from "express";
import type { UnitRow, PropertyRow } from "../db/types.js";

// Express 5's types can resolve req.params values as `string | string[]`
// once multiple middlewares are chained onto a route (the template-literal
// param inference doesn't always propagate through the overload). Route
// params are never repeated in this app, so this is always a plain string.
function param(v: string | string[] | undefined): string {
  return Array.isArray(v) ? (v[0] ?? "") : (v ?? "");
}

export const tenantsRouter = Router();

// Resolves a unit and checks it belongs to a property owned by the caller.
// Returns null (and has already sent a response) on any failure.
function resolveOwnedUnit(
  req: Request,
  res: Response,
  unitId: string
): { unit: UnitRow; property: PropertyRow } | null {
  const unit = units.findById(unitId);
  if (!unit) {
    res.status(404).json({ error: "Unit not found" });
    return null;
  }
  const property = properties.findById(unit.property_id);
  if (!property || property.owner_id !== req.user!.id) {
    res.status(404).json({ error: "Unit not found" });
    return null;
  }
  return { unit, property };
}

function hasActivePrimary(unitId: string): boolean {
  return tenancies
    .listActiveByUnit(unitId)
    .some((t) => t.is_primary_payer === 1 && t.status !== "archived");
}

const phoneSchema = z.string().regex(/^[6-9]\d{9}$/, "Enter a 10-digit Indian mobile number");
const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");

const tenantTermsSchema = z.object({
  name: z.string().min(1).max(80),
  phone: phoneSchema,
  rentAmount: z.number().int().min(0),
  depositTarget: z.number().int().min(0).default(0),
  moveInDate: dateSchema,
  isPrimaryPayer: z.boolean().default(true),
});

// ---------------------------------------------------------------------
// Invite path (B7 "Invite to the app" / A7 accept)
// ---------------------------------------------------------------------

// POST /api/units/:unitId/invites   (owner)
tenantsRouter.post("/units/:unitId/invites", requireAuth, requireRole("owner"), (req, res) => {
  const resolved = resolveOwnedUnit(req, res, param(req.params.unitId));
  if (!resolved) return;

  const parsed = tenantTermsSchema
    .extend({ expiresInDays: z.number().int().min(1).max(30).default(7) })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid input" });
    return;
  }
  const input = parsed.data;

  if (input.isPrimaryPayer && hasActivePrimary(resolved.unit.id)) {
    res.status(409).json({ error: "This unit already has a primary tenant. Start a move-out first." });
    return;
  }

  // Stacking invites for the same person on the same unit just creates
  // duplicates the tenant has to choose between. Revoke or let it lapse first.
  const live = invites.findLivePendingForUnitAndPhone(resolved.unit.id, input.phone);
  if (live) {
    res.status(409).json({
      error: `${input.name} already has a pending invite for this unit. Revoke it first, or wait for it to expire.`,
    });
    return;
  }

  const invite = invites.create({
    unitId: resolved.unit.id,
    createdBy: req.user!.id,
    name: input.name,
    phone: input.phone,
    rentAmount: input.rentAmount,
    depositTarget: input.depositTarget,
    moveInDate: input.moveInDate,
    isPrimaryPayer: input.isPrimaryPayer,
    expiresInDays: input.expiresInDays,
  });

  res.status(201).json({
    invite,
    shareUrl: `https://rentkhata.in/i/${invite.token}`,
  });
});

// GET /api/invites/:token   (public — no auth, used by the accept-invite landing page)
tenantsRouter.get("/invites/:token", (req, res) => {
  const invite = invites.findByToken(param(req.params.token));
  if (!invite) {
    res.status(404).json({ error: "This invite link isn't valid." });
    return;
  }
  if (invite.status === "revoked") {
    res.status(410).json({ error: "This invite has been revoked.", status: "revoked" });
    return;
  }
  if (invite.status === "accepted") {
    res.status(410).json({ error: "This invite has already been used.", status: "accepted" });
    return;
  }
  if (invites.isExpired(invite)) {
    res.status(410).json({ error: "This invite has expired.", status: "expired", expiresAt: invite.expires_at });
    return;
  }

  const unit = units.findById(invite.unit_id);
  const property = unit ? properties.findById(unit.property_id) : undefined;
  const owner = property ? users.findById(property.owner_id) : undefined;

  res.json({
    status: "pending",
    terms: {
      name: invite.name,
      rentAmount: invite.rent_amount,
      depositTarget: invite.deposit_target,
      moveInDate: invite.move_in_date,
      expiresAt: invite.expires_at,
    },
    unit: unit ? { label: unit.label } : null,
    property: property ? { name: property.name, city: property.city } : null,
    ownerName: owner?.name ?? null,
  });
});

// POST /api/invites/:token/accept   (tenant, authenticated)
tenantsRouter.post("/invites/:token/accept", requireAuth, requireRole("tenant"), (req, res) => {
  const invite = invites.findByToken(param(req.params.token));
  if (!invite) {
    res.status(404).json({ error: "This invite link isn't valid." });
    return;
  }
  if (invite.status !== "pending") {
    res.status(410).json({ error: `This invite is already ${invite.status}.` });
    return;
  }
  if (invites.isExpired(invite)) {
    res.status(410).json({ error: "This invite has expired." });
    return;
  }
  if (invite.phone !== req.user!.phone) {
    res.status(403).json({ error: "This invite was sent to a different phone number." });
    return;
  }
  if (invite.is_primary_payer && hasActivePrimary(invite.unit_id)) {
    res.status(409).json({ error: "This unit already has a primary tenant." });
    return;
  }

  const tenancy = tenancies.create({
    unitId: invite.unit_id,
    userId: req.user!.id,
    name: invite.name,
    phone: invite.phone,
    isOffline: false,
    isPrimaryPayer: invite.is_primary_payer === 1,
    rentAmount: invite.rent_amount,
    depositTarget: invite.deposit_target,
    openingBalance: 0, // an invited tenant starts clean — offline import is for existing tenants only
    openingDeposit: 0,
    moveInDate: invite.move_in_date,
  });

  invites.markAccepted(invite.id, tenancy.id);
  res.status(201).json({ tenancy });
});

// ---------------------------------------------------------------------
// Offline path (B7c — track without the app + opening balance)
// ---------------------------------------------------------------------

// POST /api/units/:unitId/tenants/offline   (owner)
tenantsRouter.post("/units/:unitId/tenants/offline", requireAuth, requireRole("owner"), (req, res) => {
  const resolved = resolveOwnedUnit(req, res, param(req.params.unitId));
  if (!resolved) return;

  const parsed = tenantTermsSchema
    .extend({
      openingBalance: z.number().int().min(0).default(0),
      openingDeposit: z.number().int().min(0).default(0),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid input" });
    return;
  }
  const input = parsed.data;

  if (input.isPrimaryPayer && hasActivePrimary(resolved.unit.id)) {
    res.status(409).json({ error: "This unit already has a primary tenant. Start a move-out first." });
    return;
  }
  if (input.openingDeposit > input.depositTarget) {
    res.status(400).json({ error: "Opening deposit can't exceed the deposit target." });
    return;
  }

  const tenancy = tenancies.create({
    unitId: resolved.unit.id,
    userId: null,
    name: input.name,
    phone: input.phone,
    isOffline: true,
    isPrimaryPayer: input.isPrimaryPayer,
    rentAmount: input.rentAmount,
    depositTarget: input.depositTarget,
    openingBalance: input.openingBalance,
    openingDeposit: input.openingDeposit,
    moveInDate: input.moveInDate,
  });

  res.status(201).json({ tenancy });
});

// POST /api/tenants/:id/convert-to-invite   (owner) — B7d "invite her to the app instead"
tenantsRouter.post("/tenants/:id/convert-to-invite", requireAuth, requireRole("owner"), (req, res) => {
  const tenancy = tenancies.findById(param(req.params.id));
  if (!tenancy) {
    res.status(404).json({ error: "Tenant not found" });
    return;
  }
  const unit = units.findById(tenancy.unit_id);
  const property = unit ? properties.findById(unit.property_id) : undefined;
  if (!unit || !property || property.owner_id !== req.user!.id) {
    res.status(404).json({ error: "Tenant not found" });
    return;
  }
  if (!tenancy.is_offline) {
    res.status(400).json({ error: "This tenant already uses the app." });
    return;
  }

  const invite = invites.create({
    unitId: unit.id,
    createdBy: req.user!.id,
    name: tenancy.name,
    phone: tenancy.phone,
    rentAmount: tenancy.rent_amount,
    depositTarget: tenancy.deposit_target,
    moveInDate: tenancy.move_in_date,
    isPrimaryPayer: tenancy.is_primary_payer === 1,
    expiresInDays: 7,
  });

  res.status(201).json({ invite, shareUrl: `https://rentkhata.in/i/${invite.token}` });
});

// ---------------------------------------------------------------------
// Reading tenants
// ---------------------------------------------------------------------

// GET /api/units/:unitId   (owner) — unit with its property and any active
// tenancies, each with a computed ledger. Backs the unit-detail screen.
tenantsRouter.get("/units/:unitId", requireAuth, requireRole("owner"), (req, res) => {
  const resolved = resolveOwnedUnit(req, res, param(req.params.unitId));
  if (!resolved) return;

  const occupants = tenancies
    .listActiveByUnit(resolved.unit.id)
    .map((t) => ({ ...t, ledger: computeLedger(t.id) }));

  res.json({
    unit: { id: resolved.unit.id, label: resolved.unit.label },
    property: { id: resolved.property.id, name: resolved.property.name, city: resolved.property.city },
    tenancies: occupants,
  });
});

// GET /api/me/tenancies   (tenant) — the signed-in tenant's own tenancies,
// with unit/property context and a computed ledger. Without this the tenant
// app has no way to discover which unit it should be showing.
tenantsRouter.get("/me/tenancies", requireAuth, requireRole("tenant"), (req, res) => {
  const list = tenancies.listByUser(req.user!.id).map((t) => {
    const unit = units.findById(t.unit_id);
    const property = unit ? properties.findById(unit.property_id) : undefined;
    const owner = property ? users.findById(property.owner_id) : undefined;
    return {
      tenancy: t,
      unit: unit ? { id: unit.id, label: unit.label } : null,
      property: property ? { id: property.id, name: property.name, city: property.city } : null,
      ownerName: owner?.name ?? null,
      ownerPhone: owner?.phone ?? null,
      ledger: computeLedger(t.id),
    };
  });
  res.json(list);
});

// GET /api/properties/:id/tenants   (owner) — all active tenancies, unit label included
tenantsRouter.get("/properties/:id/tenants", requireAuth, requireRole("owner"), (req, res) => {
  const property = properties.findById(param(req.params.id));
  if (!property || property.owner_id !== req.user!.id) {
    res.status(404).json({ error: "Property not found" });
    return;
  }
  const list = tenancies.listActiveByProperty(property.id).map((t) => {
    const unit = units.findById(t.unit_id);
    return { ...t, unitLabel: unit?.label ?? null, ledger: computeLedger(t.id) };
  });
  res.json(list);
});

// GET /api/tenants/:id   (owner who owns the unit, OR the tenant themselves)
tenantsRouter.get("/tenants/:id", requireAuth, (req, res) => {
  const tenancy = tenancies.findById(param(req.params.id));
  if (!tenancy) {
    res.status(404).json({ error: "Tenant not found" });
    return;
  }
  const unit = units.findById(tenancy.unit_id);
  const property = unit ? properties.findById(unit.property_id) : undefined;

  const isOwner = property?.owner_id === req.user!.id;
  const isThisTenant = tenancy.user_id === req.user!.id;
  if (!isOwner && !isThisTenant) {
    res.status(404).json({ error: "Tenant not found" });
    return;
  }

  res.json({
    tenancy,
    unit: unit ? { id: unit.id, label: unit.label } : null,
    property: property ? { id: property.id, name: property.name } : null,
    ledger: computeLedger(tenancy.id),
  });
});

// PATCH /api/tenants/:id   (owner) — correct the agreed terms after the fact
const tenancyPatchSchema = z
  .object({
    name: z.string().min(1).max(80),
    phone: phoneSchema,
    rentAmount: z.number().int().min(0),
    depositTarget: z.number().int().min(0),
    moveInDate: dateSchema,
    isPrimaryPayer: z.boolean(),
    // The figures the ledger opens at — what they already owed and had already
    // paid on day one. Editable so a data-entry mistake can be corrected.
    openingBalance: z.number().int().min(0, "Rent outstanding can't be negative"),
    openingDeposit: z.number().int().min(0, "Collected deposit can't be negative"),
  })
  .partial();

tenantsRouter.patch("/tenants/:id", requireAuth, requireRole("owner"), (req, res) => {
  const tenancy = tenancies.findById(param(req.params.id));
  if (!tenancy) {
    res.status(404).json({ error: "Tenant not found" });
    return;
  }
  const unit = units.findById(tenancy.unit_id);
  const property = unit ? properties.findById(unit.property_id) : undefined;
  if (!unit || !property || property.owner_id !== req.user!.id) {
    res.status(404).json({ error: "Tenant not found" });
    return;
  }

  const parsed = tenancyPatchSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid input" });
    return;
  }
  const input = parsed.data;

  if (tenancy.status === "archived") {
    res.status(409).json({ error: "This tenancy is closed. Its terms can't be changed." });
    return;
  }

  // An app tenant's name and phone come from the account they signed in with —
  // rewriting them here would silently desync the two.
  if (!tenancy.is_offline && (input.name !== undefined || input.phone !== undefined)) {
    res.status(409).json({
      error: "This tenant uses the app, so their name and phone come from their own account.",
    });
    return;
  }

  // Same rule the invite and offline-tenant paths enforce: one primary payer.
  if (input.isPrimaryPayer === true && tenancy.is_primary_payer !== 1) {
    const clash = tenancies
      .listActiveByUnit(unit.id)
      .some((o) => o.id !== tenancy.id && o.is_primary_payer === 1 && o.status !== "archived");
    if (clash) {
      res.status(409).json({ error: "This unit already has a primary tenant." });
      return;
    }
  }

  // Target and opening deposit can move in the same request, so check the
  // resulting pair rather than either one against today's stored value.
  // Approved deposit payments are whatever the ledger holds beyond the opening
  // figure — those are real transactions and can't be edited away here.
  if (input.depositTarget !== undefined || input.openingDeposit !== undefined) {
    const depositPaid = computeLedger(tenancy.id).depositCollected - tenancy.opening_deposit;
    const nextTarget = input.depositTarget ?? tenancy.deposit_target;
    const nextCollected = (input.openingDeposit ?? tenancy.opening_deposit) + depositPaid;
    if (nextCollected > nextTarget) {
      res.status(400).json({
        error:
          depositPaid > 0
            ? `That leaves ₹${nextCollected.toLocaleString("en-IN")} collected against a ₹${nextTarget.toLocaleString("en-IN")} target — including ₹${depositPaid.toLocaleString("en-IN")} in recorded payments.`
            : `Collected deposit can't exceed the ₹${nextTarget.toLocaleString("en-IN")} target.`,
      });
      return;
    }
  }

  tenancies.update(tenancy.id, input);

  const updated = tenancies.findById(tenancy.id)!;
  res.json({
    tenancy: updated,
    unit: { id: unit.id, label: unit.label },
    property: { id: property.id, name: property.name },
    ledger: computeLedger(updated.id),
  });
});

// GET /api/tenants/:id/statement   (owner who owns the unit, OR that tenant)
// Month-by-month view with carry-forward: each payment is applied to the oldest
// unpaid charge first, so a shortfall rolls into the next month rather than
// disappearing into a single balance figure.
tenantsRouter.get("/tenants/:id/statement", requireAuth, (req, res) => {
  const tenancy = tenancies.findById(param(req.params.id));
  if (!tenancy) {
    res.status(404).json({ error: "Tenant not found" });
    return;
  }
  const unit = units.findById(tenancy.unit_id);
  const property = unit ? properties.findById(unit.property_id) : undefined;

  const isOwner = property?.owner_id === req.user!.id;
  const isThisTenant = tenancy.user_id === req.user!.id;
  if (!isOwner && !isThisTenant) {
    res.status(404).json({ error: "Tenant not found" });
    return;
  }

  res.json({
    tenancy: { id: tenancy.id, name: tenancy.name, rentAmount: tenancy.rent_amount },
    unit: unit ? { id: unit.id, label: unit.label } : null,
    property: property ? { id: property.id, name: property.name } : null,
    ...buildStatement(tenancy.id),
  });
});

// GET /api/invites   (owner) — pending invites list (B8)
tenantsRouter.get("/invites", requireAuth, requireRole("owner"), (req, res) => {
  const list = invites.listPendingByOwner(req.user!.id).map((inv) => {
    const unit = units.findById(inv.unit_id);
    return { ...inv, unitLabel: unit?.label ?? null, expired: invites.isExpired(inv) };
  });
  res.json(list);
});

// GET /api/pending-invites   (tenant) — invites sent to this tenant
tenantsRouter.get("/pending-invites", requireAuth, requireRole("tenant"), (req, res) => {
  const list = invites.listPendingByPhone(req.user!.phone).map((inv) => {
    const unit = units.findById(inv.unit_id);
    const property = unit ? properties.findById(unit.property_id) : undefined;
    return {
      ...inv,
      unitLabel: unit?.label ?? null,
      propertyName: property?.name ?? null,
      ownerName: property ? users.findById(property.owner_id)?.name ?? null : null,
      expired: invites.isExpired(inv),
    };
  });
  res.json(list);
});

// POST /api/invites/:token/revoke   (owner)
tenantsRouter.post("/invites/:token/revoke", requireAuth, requireRole("owner"), (req, res) => {
  const invite = invites.findByToken(param(req.params.token));
  if (!invite) {
    res.status(404).json({ error: "Invite not found" });
    return;
  }
  const unit = units.findById(invite.unit_id);
  const property = unit ? properties.findById(unit.property_id) : undefined;
  if (!property || property.owner_id !== req.user!.id) {
    res.status(404).json({ error: "Invite not found" });
    return;
  }
  invites.setStatus(invite.id, "revoked");
  res.json({ ok: true });
});
