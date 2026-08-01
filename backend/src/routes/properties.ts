import { Router } from "express";
import { z } from "zod";
import * as properties from "../db/repos/properties.js";
import * as units from "../db/repos/units.js";
import { generateLabels } from "../services/unitLabels.js";
import { requireAuth, requireRole } from "../middleware/auth.js";

export const propertiesRouter = Router();
propertiesRouter.use(requireAuth, requireRole("owner"));

const createPropertySchema = z.object({
  name: z.string().min(1).max(120),
  address: z.string().min(1).max(300),
  city: z.string().min(1).max(80),
  pincode: z.string().regex(/^\d{6}$/, "Pincode must be 6 digits"),
  type: z.enum(["standalone", "building"]),
  // Only used when type = "building"
  unitCount: z
    .number()
    .int()
    .min(1, "A building needs at least 1 unit")
    .max(500, "A building can have at most 500 units")
    .optional(),
  namingPattern: z.enum(["numeric", "alpha", "custom"]).optional(),
  numericStart: z.number().int().min(1).optional(),
  customLabels: z.array(z.string().min(1)).optional(),
});

// POST /api/properties
propertiesRouter.post("/", (req, res) => {
  const parsed = createPropertySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid input" });
    return;
  }
  const input = parsed.data;

  if (input.type === "building" && !input.unitCount) {
    res.status(400).json({ error: "unitCount is required for a building" });
    return;
  }

  const property = properties.create({
    ownerId: req.user!.id,
    name: input.name,
    address: input.address,
    city: input.city,
    pincode: input.pincode,
    type: input.type,
  });

  let createdUnits;
  if (input.type === "standalone") {
    createdUnits = units.createMany(property.id, ["MAIN"]);
  } else {
    try {
      const labels = generateLabels(input.namingPattern ?? "numeric", input.unitCount!, {
        start: input.numericStart,
        custom: input.customLabels,
      });
      createdUnits = units.createMany(property.id, labels);
    } catch (e) {
      res.status(400).json({ error: e instanceof Error ? e.message : "Could not generate units" });
      return;
    }
  }

  res.status(201).json({ property, units: createdUnits });
});

// GET /api/properties
propertiesRouter.get("/", (req, res) => {
  const list = properties.listByOwner(req.user!.id);
  const withCounts = list.map((p) => {
    const unitList = units.listByProperty(p.id);
    return { ...p, unitCount: unitList.length };
  });
  res.json(withCounts);
});

// GET /api/properties/:id
propertiesRouter.get("/:id", (req, res) => {
  const property = properties.findById(req.params.id);
  if (!property || property.owner_id !== req.user!.id) {
    res.status(404).json({ error: "Property not found" });
    return;
  }
  const unitList = units.listByProperty(property.id);
  res.json({ property, units: unitList });
});

// POST /api/properties/:id/units  { label }
propertiesRouter.post("/:id/units", (req, res) => {
  const property = properties.findById(req.params.id);
  if (!property || property.owner_id !== req.user!.id) {
    res.status(404).json({ error: "Property not found" });
    return;
  }
  const parsed = z.object({ label: z.string().min(1).max(40) }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "A unit label is required" });
    return;
  }
  if (units.existsWithLabel(property.id, parsed.data.label)) {
    res.status(409).json({ error: `Unit '${parsed.data.label}' already exists on this property` });
    return;
  }
  const unit = units.create(property.id, parsed.data.label);
  res.status(201).json(unit);
});
