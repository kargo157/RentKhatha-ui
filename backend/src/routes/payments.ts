import { Router } from "express";
import { z } from "zod";
import * as payments from "../db/repos/payments.js";
import * as tenancies from "../db/repos/tenancies.js";
import * as units from "../db/repos/units.js";
import * as properties from "../db/repos/properties.js";
import { buildStatement } from "../services/statement.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import type { Request, Response } from "express";
import type { TenancyRow } from "../db/types.js";

export const paymentsRouter = Router();

function param(v: string | string[] | undefined): string {
  return Array.isArray(v) ? (v[0] ?? "") : (v ?? "");
}

interface Resolved {
  tenancy: TenancyRow;
  isOwner: boolean;
  isThisTenant: boolean;
}

function resolveTenancy(req: Request, res: Response, tenancyId: string): Resolved | null {
  const tenancy = tenancies.findById(tenancyId);
  if (!tenancy) {
    res.status(404).json({ error: "Tenant not found" });
    return null;
  }
  const unit = units.findById(tenancy.unit_id);
  const property = unit ? properties.findById(unit.property_id) : undefined;
  const isOwner = property?.owner_id === req.user!.id;
  const isThisTenant = tenancy.user_id === req.user!.id;
  if (!isOwner && !isThisTenant) {
    res.status(404).json({ error: "Tenant not found" });
    return null;
  }
  return { tenancy, isOwner, isThisTenant };
}

const amountSchema = z.number().int().positive();
const typeSchema = z.enum(["rent", "deposit"]);

// POST /api/tenants/:id/payments/manual   (owner only)
// For cash / bank transfer / UPI collected outside the app. Auto-approved
// immediately since the owner is the one attesting to it.
paymentsRouter.post("/tenants/:id/payments/manual", requireAuth, requireRole("owner"), (req, res) => {
  const resolved = resolveTenancy(req, res, param(req.params.id));
  if (!resolved || !resolved.isOwner) {
    if (resolved && !resolved.isOwner) res.status(403).json({ error: "Only the owner can record a manual payment" });
    return;
  }

  const parsed = z
    .object({ amount: amountSchema, type: typeSchema, note: z.string().max(300).optional() })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid input" });
    return;
  }

  const payment = payments.create({
    tenancyId: resolved.tenancy.id,
    type: parsed.data.type,
    amount: parsed.data.amount,
    method: "manual",
    status: "approved",
    note: parsed.data.note ?? null,
    recordedBy: req.user!.id,
  });

  res.status(201).json(payment);
});

// POST /api/tenants/:id/payments/razorpay/mock   (tenant only)
// Stands in for a real Razorpay checkout + webhook verification, neither
// of which this sandbox can reach. Same contract (amount in, approved
// payment out) so swapping in the real integration only touches this
// handler — nothing about the ledger or review flow changes.
paymentsRouter.post("/tenants/:id/payments/razorpay/mock", requireAuth, requireRole("tenant"), (req, res) => {
  const resolved = resolveTenancy(req, res, param(req.params.id));
  if (!resolved || !resolved.isThisTenant) {
    if (resolved && !resolved.isThisTenant) res.status(403).json({ error: "This isn't your tenancy" });
    return;
  }

  const parsed = z.object({ amount: amountSchema, type: typeSchema }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid input" });
    return;
  }

  const payment = payments.create({
    tenancyId: resolved.tenancy.id,
    type: parsed.data.type,
    amount: parsed.data.amount,
    method: "razorpay",
    status: "approved",
    note: "Mock payment — no real gateway in this environment",
  });

  res.status(201).json(payment);
});

// POST /api/tenants/:id/payments/screenshot   (tenant only)
// proofUrl stands in for an uploaded image (would be an S3 key in
// production; local disk in dev). Always starts pending_review.
paymentsRouter.post("/tenants/:id/payments/screenshot", requireAuth, requireRole("tenant"), (req, res) => {
  const resolved = resolveTenancy(req, res, param(req.params.id));
  if (!resolved || !resolved.isThisTenant) {
    if (resolved && !resolved.isThisTenant) res.status(403).json({ error: "This isn't your tenancy" });
    return;
  }

  const parsed = z
    .object({
      amount: amountSchema,
      type: typeSchema,
      proofUrl: z.string().min(1),
      note: z.string().max(300).optional(),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid input" });
    return;
  }

  const payment = payments.create({
    tenancyId: resolved.tenancy.id,
    type: parsed.data.type,
    amount: parsed.data.amount,
    method: "screenshot",
    status: "pending_review",
    proofUrl: parsed.data.proofUrl,
    note: parsed.data.note ?? null,
  });

  res.status(201).json(payment);
});

// GET /api/payments/:id   (owner who owns the unit, OR the tenant who paid)
// Full detail for one payment, including how it was split across outstanding
// months. Both roles get exactly the same figures.
paymentsRouter.get("/payments/:id", requireAuth, (req, res) => {
  const payment = payments.findById(param(req.params.id));
  if (!payment) {
    res.status(404).json({ error: "Payment not found" });
    return;
  }
  const resolved = resolveTenancy(req, res, payment.tenancy_id);
  if (!resolved) return;

  const unit = units.findById(resolved.tenancy.unit_id);
  const property = unit ? properties.findById(unit.property_id) : undefined;

  // Allocation only exists for approved rent payments — a pending or rejected
  // one has not moved any money yet, so it clears nothing.
  const statement = buildStatement(resolved.tenancy.id);
  const line = statement.payments.find((p) => p.id === payment.id);

  res.json({
    payment,
    tenancy: { id: resolved.tenancy.id, name: resolved.tenancy.name },
    unit: unit ? { id: unit.id, label: unit.label } : null,
    property: property ? { id: property.id, name: property.name } : null,
    allocations: line?.allocations ?? [],
    creditAdded: line?.creditAdded ?? 0,
    balanceAfter: line?.balanceAfter ?? null,
    totalOutstanding: statement.totalOutstanding,
  });
});

// GET /api/tenants/:id/payments
paymentsRouter.get("/tenants/:id/payments", requireAuth, (req, res) => {
  const resolved = resolveTenancy(req, res, param(req.params.id));
  if (!resolved) return;
  res.json(payments.listByTenancy(resolved.tenancy.id));
});

// GET /api/reviews   (owner) — pending screenshot submissions, oldest first
paymentsRouter.get("/reviews", requireAuth, requireRole("owner"), (req, res) => {
  const list = payments.listPendingByOwner(req.user!.id).map((p) => {
    const tenancy = tenancies.findById(p.tenancy_id);
    const unit = tenancy ? units.findById(tenancy.unit_id) : undefined;
    return {
      ...p,
      tenantName: tenancy?.name ?? null,
      unitLabel: unit?.label ?? null,
    };
  });
  res.json(list);
});

// POST /api/payments/:id/approve   (owner) — optionally at a different amount
paymentsRouter.post("/payments/:id/approve", requireAuth, requireRole("owner"), (req, res) => {
  const payment = payments.findById(param(req.params.id));
  if (!payment) {
    res.status(404).json({ error: "Payment not found" });
    return;
  }
  const resolved = resolveTenancy(req, res, payment.tenancy_id);
  if (!resolved || !resolved.isOwner) {
    if (resolved && !resolved.isOwner) res.status(403).json({ error: "Only the owner can review payments" });
    return;
  }
  if (payment.status !== "pending_review") {
    res.status(409).json({ error: `This payment is already ${payment.status}.` });
    return;
  }

  const parsed = z.object({ amount: amountSchema.optional() }).safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid amount" });
    return;
  }

  const updated = payments.approve(payment.id, parsed.data.amount);
  res.json(updated);
});

// POST /api/payments/:id/reject   (owner) — reason is mandatory
paymentsRouter.post("/payments/:id/reject", requireAuth, requireRole("owner"), (req, res) => {
  const payment = payments.findById(param(req.params.id));
  if (!payment) {
    res.status(404).json({ error: "Payment not found" });
    return;
  }
  const resolved = resolveTenancy(req, res, payment.tenancy_id);
  if (!resolved || !resolved.isOwner) {
    if (resolved && !resolved.isOwner) res.status(403).json({ error: "Only the owner can review payments" });
    return;
  }
  if (payment.status !== "pending_review") {
    res.status(409).json({ error: `This payment is already ${payment.status}.` });
    return;
  }

  const parsed = z.object({ reason: z.string().min(1).max(300) }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "A rejection reason is required" });
    return;
  }

  const updated = payments.reject(payment.id, parsed.data.reason);
  res.json(updated);
});
