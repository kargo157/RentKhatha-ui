import { describe, it, expect, beforeAll } from "vitest";
import request from "supertest";
import type { Express } from "express";
import { buildStatement } from "../src/services/statement.js";

let app: Express;

beforeAll(async () => {
  const { createApp } = await import("../src/index.js");
  app = createApp();
});

let phoneCounter = 9500000000;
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

async function setup(rentAmount: number, openingBalance = 0) {
  const owner = await signUp("owner", "Ramesh Reddy");
  const propRes = await request(app)
    .post("/api/properties")
    .set("Authorization", `Bearer ${owner.token}`)
    .send({ name: "Sai Nilaya", address: "A", city: "Bengaluru", pincode: "560084", type: "standalone" });
  const property = propRes.body.property;
  const unit = propRes.body.units[0];

  const tenantRes = await request(app)
    .post(`/api/units/${unit.id}/tenants/offline`)
    .set("Authorization", `Bearer ${owner.token}`)
    .send({
      name: "Priya Nair",
      phone: nextPhone(),
      rentAmount,
      depositTarget: 0,
      moveInDate: "2026-01-01",
      openingBalance,
      openingDeposit: 0,
    });
  return { owner, property, unit, tenancyId: tenantRes.body.tenancy.id as string };
}

async function bill(ownerToken: string, propertyId: string, month: string) {
  return request(app)
    .post(`/api/properties/${propertyId}/monthly-charges`)
    .set("Authorization", `Bearer ${ownerToken}`)
    .send({ month, waterBill: 0, cleaningBill: 0, otherAmount: 0 });
}

async function pay(ownerToken: string, tenancyId: string, amount: number) {
  return request(app)
    .post(`/api/tenants/${tenancyId}/payments/manual`)
    .set("Authorization", `Bearer ${ownerToken}`)
    .send({ amount, type: "rent" });
}

describe("statement: carry-forward allocation", () => {
  // The scenario from the brief, verified end to end.
  it("rolls a shortfall forward so a later full payment lands split across two months", async () => {
    const { owner, property, tenancyId } = await setup(10000);

    await bill(owner.token, property.id, "2026-01");
    await pay(owner.token, tenancyId, 9000);

    await bill(owner.token, property.id, "2026-02");
    await pay(owner.token, tenancyId, 10000);

    await bill(owner.token, property.id, "2026-03");
    await pay(owner.token, tenancyId, 11000);

    const s = buildStatement(tenancyId);

    expect(s.months.map((m) => [m.month, m.due, m.paid, m.outstanding])).toEqual([
      ["2026-01", 10000, 10000, 0],
      ["2026-02", 10000, 10000, 0],
      ["2026-03", 10000, 10000, 0],
    ]);
    expect(s.totalOutstanding).toBe(0);
    expect(s.credit).toBe(0);

    // Payment 2 (₹10,000) must split: ₹1,000 clears January, ₹9,000 to February.
    const second = s.payments[1];
    expect(second.amount).toBe(10000);
    expect(second.allocations).toEqual([
      { month: "2026-01", label: expect.any(String), amount: 1000 },
      { month: "2026-02", label: expect.any(String), amount: 9000 },
    ]);
    expect(second.balanceAfter).toBe(1000); // February still short by ₹1,000

    // Payment 3 (₹11,000) clears February's ₹1,000 then covers March in full.
    const third = s.payments[2];
    expect(third.allocations).toEqual([
      { month: "2026-02", label: expect.any(String), amount: 1000 },
      { month: "2026-03", label: expect.any(String), amount: 10000 },
    ]);
    expect(third.balanceAfter).toBe(0);
  });

  it("reports the intermediate state correctly after only the first short payment", async () => {
    const { owner, property, tenancyId } = await setup(10000);
    await bill(owner.token, property.id, "2026-01");
    await pay(owner.token, tenancyId, 9000);

    const s = buildStatement(tenancyId);
    expect(s.months[0]).toMatchObject({ month: "2026-01", due: 10000, paid: 9000, outstanding: 1000 });
    expect(s.totalOutstanding).toBe(1000);
    expect(s.payments[0].balanceAfter).toBe(1000);
  });

  it("turns an overpayment into carry-forward credit rather than a negative month", async () => {
    const { owner, property, tenancyId } = await setup(10000);
    await bill(owner.token, property.id, "2026-01");
    await pay(owner.token, tenancyId, 12000);

    const s = buildStatement(tenancyId);
    expect(s.months[0].outstanding).toBe(0);
    expect(s.totalOutstanding).toBe(0);
    expect(s.credit).toBe(2000);
    expect(s.payments[0].creditAdded).toBe(2000);
  });

  it("puts an offline tenant's opening balance ahead of the first billed month", async () => {
    const { owner, property, tenancyId } = await setup(10000, 5000);
    await bill(owner.token, property.id, "2026-01");
    await pay(owner.token, tenancyId, 6000);

    const s = buildStatement(tenancyId);
    // ₹5,000 clears the brought-forward debt, the remaining ₹1,000 hits January.
    expect(s.months[0]).toMatchObject({ month: null, due: 5000, paid: 5000, outstanding: 0 });
    expect(s.months[1]).toMatchObject({ month: "2026-01", due: 10000, paid: 1000, outstanding: 9000 });
    expect(s.payments[0].allocations).toEqual([
      { month: null, label: "Brought forward", amount: 5000 },
      { month: "2026-01", label: expect.any(String), amount: 1000 },
    ]);
  });

  it("ignores payments that are pending review or rejected", async () => {
    const { owner, property, unit, tenancyId } = await setup(10000);
    await bill(owner.token, property.id, "2026-01");

    // A screenshot proof sits in pending_review until the owner acts on it.
    const tenantUser = await signUp("tenant", "Priya Nair");
    await request(app)
      .post(`/api/units/${unit.id}/invites`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ name: "X", phone: tenantUser.phone, rentAmount: 1, depositTarget: 0, moveInDate: "2026-01-01" });

    const s = buildStatement(tenancyId);
    expect(s.totalPaid).toBe(0);
    expect(s.months[0].outstanding).toBe(10000);
  });
});

describe("statement: access control", () => {
  it("lets the owner read it but not an unrelated owner", async () => {
    const { owner, property, tenancyId } = await setup(10000);
    await bill(owner.token, property.id, "2026-01");

    const mine = await request(app)
      .get(`/api/tenants/${tenancyId}/statement`)
      .set("Authorization", `Bearer ${owner.token}`);
    expect(mine.status).toBe(200);
    expect(mine.body.months).toHaveLength(1);

    const stranger = await signUp("owner", "Someone Else");
    const theirs = await request(app)
      .get(`/api/tenants/${tenancyId}/statement`)
      .set("Authorization", `Bearer ${stranger.token}`);
    expect(theirs.status).toBe(404);
  });
});
