import { Router } from "express";
import { z } from "zod";
import * as properties from "../db/repos/properties.js";
import * as billsRepo from "../db/repos/bills.js";
import * as tenancies from "../db/repos/tenancies.js";
import * as units from "../db/repos/units.js";
import * as monthlyCharges from "../db/repos/monthlyCharges.js";
import { previewSplit, generateBills, occupiedUnitsForMonth } from "../services/billing.js";
import { requireAuth, requireRole } from "../middleware/auth.js";

export const billingRouter = Router();

const monthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Use YYYY-MM");
const chargesBodySchema = z.object({
  month: monthSchema,
  waterBill: z.number().int().min(0).default(0),
  cleaningBill: z.number().int().min(0).default(0),
  otherLabel: z.string().max(60).nullable().default(null),
  otherAmount: z.number().int().min(0).default(0),
});

function ownedProperty(req: import("express").Request, res: import("express").Response, propertyId: string) {
  const property = properties.findById(propertyId);
  if (!property || property.owner_id !== req.user!.id) {
    res.status(404).json({ error: "Property not found" });
    return null;
  }
  return property;
}

// POST /api/properties/:id/monthly-charges/preview
// Live preview as the owner types (B6) — computes the split without
// persisting anything.
billingRouter.post(
  "/properties/:id/monthly-charges/preview",
  requireAuth,
  requireRole("owner"),
  (req, res) => {
    const property = ownedProperty(req, res, String(req.params.id));
    if (!property) return;

    const parsed = chargesBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid input" });
      return;
    }
    const { month, waterBill, cleaningBill, otherAmount } = parsed.data;
    const preview = previewSplit(property.id, month, waterBill, cleaningBill, otherAmount);
    res.json(preview);
  }
);

// POST /api/properties/:id/monthly-charges
// Persists the charge entry and generates/updates one bill per occupied
// unit's primary tenancy. Safe to call again for the same month: existing
// bills are updated in place with a recorded edit trail, not duplicated.
billingRouter.post("/properties/:id/monthly-charges", requireAuth, requireRole("owner"), (req, res) => {
  const property = ownedProperty(req, res, String(req.params.id));
  if (!property) return;

  const parsed = chargesBodySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid input" });
    return;
  }
  const { month, waterBill, cleaningBill, otherLabel, otherAmount } = parsed.data;

  const occupied = occupiedUnitsForMonth(property.id, month);
  if (occupied.length === 0) {
    res.status(400).json({ error: "No occupied units for that month — nothing to bill." });
    return;
  }

  const charge = monthlyCharges.upsert({
    propertyId: property.id,
    month,
    waterBill,
    cleaningBill,
    otherLabel,
    otherAmount,
    occupiedUnits: occupied.length,
  });

  const result = generateBills(property.id, month, waterBill, cleaningBill, otherAmount, req.user!.id);

  res.status(201).json({ charge, result });
});

// GET /api/properties/:id/monthly-charges/:month
billingRouter.get("/properties/:id/monthly-charges/:month", requireAuth, requireRole("owner"), (req, res) => {
  const property = ownedProperty(req, res, String(req.params.id));
  if (!property) return;
  const month = String(req.params.month);
  const charge = monthlyCharges.findByPropertyMonth(property.id, month);
  if (!charge) {
    res.status(404).json({ error: "No charges entered for that month yet" });
    return;
  }
  res.json(charge);
});

// GET /api/bills/:id  (owner who owns it, or the tenant it belongs to)
billingRouter.get("/bills/:id", requireAuth, (req, res) => {
  const bill = billsRepo.findById(String(req.params.id));
  if (!bill) {
    res.status(404).json({ error: "Bill not found" });
    return;
  }
  const tenancy = tenancies.findById(bill.tenancy_id);
  const unit = tenancy ? units.findById(tenancy.unit_id) : undefined;
  const property = unit ? properties.findById(unit.property_id) : undefined;

  const isOwner = property?.owner_id === req.user!.id;
  const isThisTenant = tenancy?.user_id === req.user!.id;
  if (!isOwner && !isThisTenant) {
    res.status(404).json({ error: "Bill not found" });
    return;
  }

  res.json({ bill, edits: billsRepo.listEditsByBill(bill.id) });
});

// GET /api/tenants/:id/bills
billingRouter.get("/tenants/:id/bills", requireAuth, (req, res) => {
  const tenancy = tenancies.findById(String(req.params.id));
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
  res.json(billsRepo.listByTenancy(tenancy.id));
});
