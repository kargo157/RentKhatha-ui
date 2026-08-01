import { describe, it, expect, beforeAll } from "vitest";
import request from "supertest";
import type { Express } from "express";

// Imported dynamically inside beforeAll so tests/setup.ts (which sets
// DATABASE_PATH) has already run before src/db/client.ts is evaluated.
let app: Express;

beforeAll(async () => {
  const { createApp } = await import("../src/index.js");
  app = createApp();
});

async function getOtpCode(phone: string): Promise<string> {
  const res = await request(app).post("/api/auth/otp/request").send({ phone });
  expect(res.status).toBe(200);
  return res.body.devCode as string;
}

describe("GET /api/health", () => {
  it("returns ok", async () => {
    const res = await request(app).get("/api/health");
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("ok");
  });
});

describe("auth: OTP request", () => {
  it("rejects a malformed phone number", async () => {
    const res = await request(app).post("/api/auth/otp/request").send({ phone: "12345" });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/10-digit/i);
  });

  it("accepts a valid Indian mobile number", async () => {
    const res = await request(app).post("/api/auth/otp/request").send({ phone: "9845041127" });
    expect(res.status).toBe(200);
    expect(res.body.sent).toBe(true);
    expect(res.body.devCode).toMatch(/^\d{6}$/);
  });
});

describe("auth: OTP verify + signup", () => {
  it("rejects an incorrect code", async () => {
    const phone = "9845041128";
    await getOtpCode(phone);
    const res = await request(app)
      .post("/api/auth/otp/verify")
      .send({ phone, code: "000000" });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/doesn't match/i);
  });

  it("reports newUser:true for a correct code with no existing account", async () => {
    const phone = "9845041129";
    const code = await getOtpCode(phone);
    const res = await request(app).post("/api/auth/otp/verify").send({ phone, code });
    expect(res.status).toBe(200);
    expect(res.body.newUser).toBe(true);
    expect(res.body.token).toBeUndefined();
  });

  it("creates an owner account and returns a usable token when name+role are supplied", async () => {
    const phone = "9845041130";
    const code = await getOtpCode(phone);
    const res = await request(app)
      .post("/api/auth/otp/verify")
      .send({ phone, code, name: "Ramesh Reddy", role: "owner" });

    expect(res.status).toBe(200);
    expect(res.body.newUser).toBe(false);
    expect(typeof res.body.token).toBe("string");
    expect(res.body.user).toMatchObject({ name: "Ramesh Reddy", phone, role: "owner" });
  });

  it("logs an existing user back in without creating a duplicate account", async () => {
    const phone = "9845041131";
    const code1 = await getOtpCode(phone);
    const first = await request(app)
      .post("/api/auth/otp/verify")
      .send({ phone, code: code1, name: "Deepa Iyer", role: "tenant" });
    const firstId = first.body.user.id;

    const code2 = await getOtpCode(phone);
    const second = await request(app).post("/api/auth/otp/verify").send({ phone, code: code2 });

    expect(second.status).toBe(200);
    expect(second.body.newUser).toBe(false);
    expect(second.body.user.id).toBe(firstId);
  });

  it("rejects a code once it has already been consumed (replay protection)", async () => {
    const phone = "9845041132";
    const code = await getOtpCode(phone);
    const first = await request(app)
      .post("/api/auth/otp/verify")
      .send({ phone, code, name: "Vikram Rao", role: "tenant" });
    expect(first.status).toBe(200);

    const replay = await request(app).post("/api/auth/otp/verify").send({ phone, code });
    expect(replay.status).toBe(400);
    expect(replay.body.error).toMatch(/request a code/i);
  });
});

describe("auth: protected routes", () => {
  async function signUpOwner(phone: string) {
    const code = await getOtpCode(phone);
    const res = await request(app)
      .post("/api/auth/otp/verify")
      .send({ phone, code, name: "Priya Nair", role: "owner" });
    return res.body.token as string;
  }

  it("rejects /me with no Authorization header", async () => {
    const res = await request(app).get("/api/auth/me");
    expect(res.status).toBe(401);
  });

  it("rejects /me with a garbage token", async () => {
    const res = await request(app).get("/api/auth/me").set("Authorization", "Bearer not-a-real-token");
    expect(res.status).toBe(401);
  });

  it("returns the caller's own profile with a valid token", async () => {
    const token = await signUpOwner("9845041133");
    const res = await request(app).get("/api/auth/me").set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ name: "Priya Nair", role: "owner" });
  });
});
