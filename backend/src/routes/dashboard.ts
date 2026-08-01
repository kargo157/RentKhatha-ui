import { Router } from "express";
import { z } from "zod";
import { getDashboard } from "../services/dashboard.js";
import { requireAuth, requireRole } from "../middleware/auth.js";

export const dashboardRouter = Router();

function currentMonth(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

// GET /api/dashboard?month=YYYY-MM   (owner) — defaults to the current month
dashboardRouter.get("/dashboard", requireAuth, requireRole("owner"), (req, res) => {
  const parsed = z
    .object({ month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).optional() })
    .safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: "Use YYYY-MM for the month query param" });
    return;
  }
  const month = parsed.data.month ?? currentMonth();
  res.json(getDashboard(req.user!.id, month));
});
