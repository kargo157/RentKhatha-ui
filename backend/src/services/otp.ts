// Dev-mode OTP. Real phone-OTP needs Firebase Auth (or an SMS gateway),
// neither reachable from this sandbox's network. This keeps the exact same
// contract (requestOtp -> code sent, verifyOtp -> code checked) so swapping
// in Firebase Admin SDK later only touches this one file.
//
// In-memory store is fine for dev/single-process; a real deployment would
// use Redis or a DB table with a TTL.

interface OtpEntry {
  code: string;
  expiresAt: number;
  attempts: number;
}

const otpStore = new Map<string, OtpEntry>();

const OTP_TTL_MS = 5 * 60 * 1000;
const MAX_ATTEMPTS = 5;

function generateCode(): string {
  return String(Math.floor(100000 + Math.random() * 900000));
}

export function requestOtp(phone: string): { code: string; expiresInSeconds: number } {
  const code = generateCode();
  otpStore.set(phone, { code, expiresAt: Date.now() + OTP_TTL_MS, attempts: 0 });
  // Real implementation: send via Firebase Auth / Twilio here instead of
  // returning the code. Returned here only so the dev client can display it
  // (there is no real SMS channel to receive it on).
  return { code, expiresInSeconds: OTP_TTL_MS / 1000 };
}

export type OtpVerifyResult =
  | { ok: true }
  | { ok: false; reason: "not_requested" | "expired" | "too_many_attempts" | "mismatch" };

export function verifyOtp(phone: string, code: string, clearOnSuccess: boolean = true): OtpVerifyResult {
  const entry = otpStore.get(phone);
  if (!entry) return { ok: false, reason: "not_requested" };
  if (Date.now() > entry.expiresAt) {
    otpStore.delete(phone);
    return { ok: false, reason: "expired" };
  }
  if (entry.attempts >= MAX_ATTEMPTS) {
    return { ok: false, reason: "too_many_attempts" };
  }
  if (entry.code !== code) {
    entry.attempts += 1;
    return { ok: false, reason: "mismatch" };
  }
  if (clearOnSuccess) {
    otpStore.delete(phone);
  }
  return { ok: true };
}

// Test/dev helper only.
export function _clearOtpStore(): void {
  otpStore.clear();
}
