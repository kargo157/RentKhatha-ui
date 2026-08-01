import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import request from "supertest";
import type { Express } from "express";
import {
  portfolioSummaryFor,
  overdueTenantsFor,
  getTenantBalanceFor,
  draftReminderFor,
  buildOwnerTools,
} from "../src/services/aiTools.js";

// The AI tools always read the *current* month internally, and the dashboard
// only counts the current month as overdue once it is past the 5th. Freezing
// the clock to mid-month satisfies both, so these assertions hold whenever the
// suite runs — only Date is faked, leaving timers and async I/O untouched.
const FROZEN_NOW = new Date(2026, 6, 15, 12, 0, 0); // 15 Jul 2026
const TEST_MONTH = `${FROZEN_NOW.getFullYear()}-${String(FROZEN_NOW.getMonth() + 1).padStart(2, "0")}`;
// Comfortably before TEST_MONTH so every tenant counts as occupied that month.
const MOVE_IN_DATE = "2026-01-01";

let app: Express;

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(FROZEN_NOW);
  const { createApp } = await import("../src/index.js");
  app = createApp();
});

afterAll(() => {
  vi.useRealTimers();
});

let phoneCounter = 9200000000;
function nextPhone(): string {
  return String(phoneCounter++);
}

async function signUp(role: "owner" | "tenant", name: string, phone?: string) {
  const p = phone ?? nextPhone();
  const otpRes = await request(app).post("/api/auth/otp/request").send({ phone: p });
  const code = otpRes.body.devCode as string;
  const res = await request(app).post("/api/auth/otp/verify").send({ phone: p, code, name, role });
  return { token: res.body.token as string, userId: res.body.user.id as string, phone: p };
}

async function makeBuilding(ownerToken: string, unitCount: number) {
  const res = await request(app)
    .post("/api/properties")
    .set("Authorization", `Bearer ${ownerToken}`)
    .send({ name: "Sai Nilaya", address: "A", city: "Bengaluru", pincode: "560084", type: "building", unitCount, namingPattern: "numeric" });
  return { property: res.body.property, units: res.body.units as Array<{ id: string; label: string }> };
}

async function addOfflineTenant(ownerToken: string, unitId: string, name: string, rentAmount = 10000) {
  const res = await request(app)
    .post(`/api/units/${unitId}/tenants/offline`)
    .set("Authorization", `Bearer ${ownerToken}`)
    .send({ name, phone: nextPhone(), rentAmount, depositTarget: 30000, moveInDate: MOVE_IN_DATE });
  return res.body.tenancy;
}

describe("ai tools: raw logic (no model needed)", () => {
  it("portfolioSummaryFor reflects real billed and collected amounts", async () => {
    const owner = await signUp("owner", "Ramesh Reddy");
    const { property, units } = await makeBuilding(owner.token, 1);
    const t = await addOfflineTenant(owner.token, units[0].id, "Vikram Rao", 10000);
    await request(app)
      .post(`/api/properties/${property.id}/monthly-charges`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ month: TEST_MONTH, waterBill: 0, cleaningBill: 0, otherAmount: 0 });
    await request(app)
      .post(`/api/tenants/${t.id}/payments/manual`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ amount: 4000, type: "rent" });

    const summary = portfolioSummaryFor(owner.userId);
    expect(summary.expected).toBe(10000);
    expect(summary.collected).toBe(4000);
    expect(summary.outstanding).toBe(6000);
  });

  it("overdueTenantsFor lists an unpaid past-due tenant by name and balance", async () => {
    const owner = await signUp("owner", "Ramesh Reddy");
    const { property, units } = await makeBuilding(owner.token, 1);
    await addOfflineTenant(owner.token, units[0].id, "Priya Nair", 12000);
    await request(app)
      .post(`/api/properties/${property.id}/monthly-charges`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ month: TEST_MONTH, waterBill: 0, cleaningBill: 0, otherAmount: 0 });

    const overdue = overdueTenantsFor(owner.userId);
    expect(overdue).toHaveLength(1);
    expect(overdue[0]).toMatchObject({ name: "Priya Nair", balance: 12000, hasApp: false });
  });

  it("getTenantBalanceFor finds a tenant by partial, case-insensitive name match", async () => {
    const owner = await signUp("owner", "Ramesh Reddy");
    const { units } = await makeBuilding(owner.token, 1);
    await addOfflineTenant(owner.token, units[0].id, "Fatima Sheikh", 12500);

    const result = getTenantBalanceFor(owner.userId, "fatima");
    expect(result.status).toBe("found");
    if (result.status === "found") {
      expect(result.tenant.name).toBe("Fatima Sheikh");
      expect(result.tenant.unitLabel).toBe("101");
    }
  });

  it("getTenantBalanceFor reports not_found for a name that doesn't match anyone", async () => {
    const owner = await signUp("owner", "Ramesh Reddy");
    await makeBuilding(owner.token, 1);
    const result = getTenantBalanceFor(owner.userId, "Nobody Here");
    expect(result.status).toBe("not_found");
  });

  it("getTenantBalanceFor reports ambiguous when two tenants share a name fragment", async () => {
    const owner = await signUp("owner", "Ramesh Reddy");
    const { units } = await makeBuilding(owner.token, 2);
    await addOfflineTenant(owner.token, units[0].id, "Mohan Kumar");
    await addOfflineTenant(owner.token, units[1].id, "Sudha Kumar");

    const result = getTenantBalanceFor(owner.userId, "kumar");
    expect(result.status).toBe("ambiguous");
    if (result.status === "ambiguous") expect(result.matches).toHaveLength(2);
  });

  it("draftReminderFor produces a balance-aware message for an overdue tenant", async () => {
    const owner = await signUp("owner", "Ramesh Reddy");
    const { property, units } = await makeBuilding(owner.token, 1);
    await addOfflineTenant(owner.token, units[0].id, "Deepa Iyer", 9150);
    await request(app)
      .post(`/api/properties/${property.id}/monthly-charges`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ month: TEST_MONTH, waterBill: 0, cleaningBill: 0, otherAmount: 0 });

    const result = draftReminderFor(owner.userId, "Deepa");
    expect(result.status).toBe("found");
    if (result.status === "found") {
      expect(result.message).toContain("Deepa Iyer");
      expect(result.message).toContain("9150");
    }
  });

  it("draftReminderFor produces a friendly confirmation for a settled tenant, not a reminder", async () => {
    const owner = await signUp("owner", "Ramesh Reddy");
    const { units } = await makeBuilding(owner.token, 1);
    await addOfflineTenant(owner.token, units[0].id, "Sneha Kulkarni", 10000);
    // No bill generated -> balance is 0

    const result = draftReminderFor(owner.userId, "Sneha");
    expect(result.status).toBe("found");
    if (result.status === "found") {
      expect(result.message.toLowerCase()).toContain("up to date");
      expect(result.message.toLowerCase()).not.toContain("pending");
    }
  });

  it("critical: tools are scoped per-owner and cannot see another owner's tenants", async () => {
    const owner1 = await signUp("owner", "Ramesh Reddy");
    const owner2 = await signUp("owner", "Sunita Rao");
    const { units } = await makeBuilding(owner1.token, 1);
    await addOfflineTenant(owner1.token, units[0].id, "Owner1 Exclusive Tenant");

    // owner2's tools should never find owner1's tenant, no matter the name
    const result = getTenantBalanceFor(owner2.userId, "Owner1 Exclusive Tenant");
    expect(result.status).toBe("not_found");

    const overdue = overdueTenantsFor(owner2.userId);
    expect(overdue).toHaveLength(0);
  });

  it("buildOwnerTools constructs four well-formed tools without throwing", async () => {
    const owner = await signUp("owner", "Ramesh Reddy");
    const tools = buildOwnerTools(owner.userId);
    expect(tools).toHaveLength(4);
    expect(tools.map((t) => t.name).sort()).toEqual([
      "draftReminderMessage",
      "getPortfolioSummary",
      "getTenantBalance",
      "listOverdueTenants",
    ]);
  });
});

describe("ai chat route: access control and configuration state", () => {
  it("rejects an unauthenticated request", async () => {
    const res = await request(app).post("/api/ai/chat").send({ messages: [] });
    expect(res.status).toBe(401);
  });

  it("rejects a tenant — the assistant is owner-only", async () => {
    const tenant = await signUp("tenant", "Some Tenant");
    const res = await request(app)
      .post("/api/ai/chat")
      .set("Authorization", `Bearer ${tenant.token}`)
      .send({ messages: [{ role: "user", content: "hi" }] });
    expect(res.status).toBe(403);
  });

  it("returns a clean 500 with no ANTHROPIC_API_KEY configured, rather than crashing", async () => {
    const owner = await signUp("owner", "Ramesh Reddy");
    const res = await request(app)
      .post("/api/ai/chat")
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ messages: [{ role: "user", content: "Who hasn't paid?" }] });
    expect(res.status).toBe(500);
    expect(res.body.error).toMatch(/ANTHROPIC_API_KEY/);
  });

  it("rejects a malformed message list", async () => {
    const owner = await signUp("owner", "Ramesh Reddy");
    const res = await request(app)
      .post("/api/ai/chat")
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ messages: [{ role: "narrator", content: "not a valid role" }] });
    expect(res.status).toBe(400);
  });

  it("GET /api/ai/status reports unconfigured when no key is set", async () => {
    const owner = await signUp("owner", "Ramesh Reddy");
    const res = await request(app).get("/api/ai/status").set("Authorization", `Bearer ${owner.token}`);
    expect(res.status).toBe(200);
    expect(res.body.configured).toBe(false);
  });

  it("status endpoint is also owner-only", async () => {
    const tenant = await signUp("tenant", "Some Tenant");
    const res = await request(app).get("/api/ai/status").set("Authorization", `Bearer ${tenant.token}`);
    expect(res.status).toBe(403);
  });
});
