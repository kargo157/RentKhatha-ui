import { Router } from "express";
import { z } from "zod";
import * as users from "../db/repos/users.js";
import { requestOtp, verifyOtp } from "../services/otp.js";
import { signToken } from "../services/jwt.js";
import { requireAuth } from "../middleware/auth.js";

export const authRouter = Router();

const phoneSchema = z
  .string()
  .regex(/^[6-9]\d{9}$/, "Enter a 10-digit Indian mobile number");

// POST /api/auth/otp/request  { phone }
authRouter.post("/otp/request", (req, res) => {
  const parsed = z.object({ phone: phoneSchema }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid phone" });
    return;
  }
  const { code, expiresInSeconds } = requestOtp(parsed.data.phone);
  // Dev-mode only: a real SMS/Firebase integration would not return the
  // code in the response. Returned here so the frontend can display it,
  // since there's no real SMS channel in this environment to receive it on.
  res.json({ sent: true, expiresInSeconds, devCode: code });
});

// POST /api/auth/otp/verify  { phone, code, name?, role? }
// If the phone is new, name + role are required and an account is created.
authRouter.post("/otp/verify", (req, res) => {
  const schema = z.object({
    phone: phoneSchema,
    code: z.string().length(6),
    name: z.string().min(1).max(80).optional(),
    role: z.enum(["owner", "tenant"]).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid input" });
    return;
  }
  const { phone, code, name, role } = parsed.data;

  // Don't clear OTP yet if this is the first call without name/role
  const shouldClearOtp = !!(name && role);
  const result = verifyOtp(phone, code, shouldClearOtp);
  if (!result.ok) {
    const messages: Record<typeof result.reason, string> = {
      not_requested: "Request a code before verifying.",
      expired: "That code has expired. Request a new one.",
      too_many_attempts: "Too many wrong attempts. Request a new code.",
      mismatch: "That code doesn't match.",
    };
    res.status(400).json({ error: messages[result.reason] });
    return;
  }

  let user = users.findByPhone(phone);
  if (!user) {
    if (!name || !role) {
      res.status(200).json({ newUser: true, verified: true });
      return;
    }
    user = users.create({ phone, name, role });
  }

  const token = signToken({ sub: user.id, phone: user.phone, role: user.role });
  res.json({
    newUser: false,
    token,
    user: { id: user.id, name: user.name, phone: user.phone, role: user.role },
  });
});

// GET /api/auth/me
authRouter.get("/me", requireAuth, (req, res) => {
  const user = users.findById(req.user!.id);
  if (!user) {
    res.status(404).json({ error: "User not found" });
    return;
  }
  res.json({ id: user.id, name: user.name, phone: user.phone, role: user.role, email: user.email });
});
