import { Router } from "express";
import { z } from "zod";
import * as tenancies from "../db/repos/tenancies.js";
import * as units from "../db/repos/units.js";
import * as properties from "../db/repos/properties.js";
import * as settlements from "../db/repos/settlements.js";
import { computeLedger } from "../services/ledger.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import type { Request, Response } from "express";
import type { TenancyRow } from "../db/types.js";

export const moveoutRouter = Router();

function param(v: string | string[] | undefined): string {
  return Array.isArray(v) ? (v[0] ?? "") : (v ?? "");
}

const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");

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

// POST /api/tenants/:id/moveout/request   (tenant) — propose a date
moveoutRouter.post("/tenants/:id/moveout/request", requireAuth, requireRole("tenant"), (req, res) => {
  const resolved = resolveTenancy(req, res, param(req.params.id));
  if (!resolved) return;
  if (!resolved.isThisTenant) {
    res.status(403).json({ error: "This isn't your tenancy" });
    return;
  }
  if (resolved.tenancy.status === "archived") {
    res.status(409).json({ error: "This tenancy has already ended." });
    return;
  }

  const parsed = z.object({ date: dateSchema, note: z.string().max(300).optional() }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid input" });
    return;
  }

  tenancies.setRequestedMoveOut(resolved.tenancy.id, parsed.data.date);
  res.status(201).json({ ok: true, requestedMoveOutDate: parsed.data.date });
});

// POST /api/tenants/:id/moveout/settle   (owner) — the actual finalize step.
// The owner picks the final date (accepting the tenant's proposal or a
// different one) and itemizes any deductions beyond unpaid rent, which is
// always computed server-side from the real ledger rather than trusted from
// the client.
moveoutRouter.post("/tenants/:id/moveout/settle", requireAuth, requireRole("owner"), (req, res) => {
  const resolved = resolveTenancy(req, res, param(req.params.id));
  if (!resolved || !resolved.isOwner) {
    if (resolved && !resolved.isOwner) res.status(403).json({ error: "Only the owner can settle a move-out" });
    return;
  }
  if (resolved.tenancy.status === "archived") {
    res.status(409).json({ error: "This tenancy has already been settled." });
    return;
  }

  const parsed = z
    .object({
      moveOutDate: dateSchema,
      deductions: z
        .array(z.object({ label: z.string().min(1).max(80), amount: z.number().int().positive() }))
        .default([]),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid input" });
    return;
  }

  const ledger = computeLedger(resolved.tenancy.id);
  const unpaidRent = Math.max(0, ledger.rentBalance);
  const extraDeductions = parsed.data.deductions.reduce((sum, d) => sum + d.amount, 0);
  const refundAmount = Math.max(0, ledger.depositCollected - unpaidRent - extraDeductions);

  const settlement = settlements.create({
    tenancyId: resolved.tenancy.id,
    moveOutDate: parsed.data.moveOutDate,
    depositHeld: ledger.depositCollected,
    unpaidRentDeducted: unpaidRent,
    deductions: parsed.data.deductions,
    refundAmount,
    settledBy: req.user!.id,
  });

  tenancies.finalizeMoveOut(resolved.tenancy.id, parsed.data.moveOutDate);

  res.status(201).json({ settlement: { ...settlement, deductions: parsed.data.deductions } });
});

// GET /api/tenants/:id/moveout/settlement
moveoutRouter.get("/tenants/:id/moveout/settlement", requireAuth, (req, res) => {
  const resolved = resolveTenancy(req, res, param(req.params.id));
  if (!resolved) return;
  const settlement = settlements.findByTenancy(resolved.tenancy.id);
  if (!settlement) {
    res.status(404).json({ error: "No settlement recorded yet" });
    return;
  }
  res.json({ ...settlement, deductions: JSON.parse(settlement.deductions_json) });
});

// GET /api/tenants/archived   (owner) — B16 past tenants
moveoutRouter.get("/tenants/archived", requireAuth, requireRole("owner"), (req, res) => {
  const list = tenancies.listArchivedByOwner(req.user!.id).map((t) => {
    const unit = units.findById(t.unit_id);
    const settlement = settlements.findByTenancy(t.id);
    return {
      ...t,
      unitLabel: unit?.label ?? null,
      settlement: settlement ? { ...settlement, deductions: JSON.parse(settlement.deductions_json) } : null,
    };
  });
  res.json(list);
});
