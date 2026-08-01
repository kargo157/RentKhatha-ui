import { describe, it, expect, beforeAll } from "vitest";
import request from "supertest";
import type { Express } from "express";

let app: Express;

beforeAll(async () => {
  const { createApp } = await import("../src/index.js");
  app = createApp();
});

let phoneCounter = 9300000000;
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

async function ownerWithAppTenant(rentAmount = 10000, depositTarget = 50000) {
  const owner = await signUp("owner", "Ramesh Reddy");
  const propRes = await request(app)
    .post("/api/properties")
    .set("Authorization", `Bearer ${owner.token}`)
    .send({ name: "Sai Nilaya", address: "A", city: "Bengaluru", pincode: "560084", type: "building", unitCount: 1 });
  const unitId = propRes.body.units[0].id as string;

  const tenantPhone = nextPhone();
  const invRes = await request(app)
    .post(`/api/units/${unitId}/invites`)
    .set("Authorization", `Bearer ${owner.token}`)
    .send({ name: "Priya Nair", phone: tenantPhone, rentAmount, depositTarget, moveInDate: "2025-03-01" });
  const tenant = await signUp("tenant", "Priya Nair", tenantPhone);
  const accepted = await request(app)
    .post(`/api/invites/${invRes.body.invite.token}/accept`)
    .set("Authorization", `Bearer ${tenant.token}`);

  return { owner, tenant, tenancyId: accepted.body.tenancy.id as string, propertyId: propRes.body.property.id as string };
}

describe("move-out: tenant request", () => {
  it("lets the tenant propose a move-out date", async () => {
    const { tenant, tenancyId } = await ownerWithAppTenant();
    const res = await request(app)
      .post(`/api/tenants/${tenancyId}/moveout/request`)
      .set("Authorization", `Bearer ${tenant.token}`)
      .send({ date: "2026-08-31", note: "New job in Chennai" });
    expect(res.status).toBe(201);
  });

  it("blocks the owner from using the tenant-only request endpoint", async () => {
    const { owner, tenancyId } = await ownerWithAppTenant();
    const res = await request(app)
      .post(`/api/tenants/${tenancyId}/moveout/request`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ date: "2026-08-31" });
    expect(res.status).toBe(403);
  });

  it("blocks a different tenant from requesting move-out on someone else's tenancy", async () => {
    const { tenancyId } = await ownerWithAppTenant();
    const stranger = await signUp("tenant", "Random Person");
    const res = await request(app)
      .post(`/api/tenants/${tenancyId}/moveout/request`)
      .set("Authorization", `Bearer ${stranger.token}`)
      .send({ date: "2026-08-31" });
    expect(res.status).toBe(404);
  });
});

describe("move-out: settlement calculation", () => {
  it("computes a clean refund with no deductions when fully paid up", async () => {
    const { owner, tenancyId } = await ownerWithAppTenant(10000, 40000);
    await request(app)
      .post(`/api/tenants/${tenancyId}/payments/manual`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ amount: 40000, type: "deposit" });

    const res = await request(app)
      .post(`/api/tenants/${tenancyId}/moveout/settle`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ moveOutDate: "2026-08-31", deductions: [] });

    expect(res.status).toBe(201);
    expect(res.body.settlement.deposit_held).toBe(40000);
    expect(res.body.settlement.unpaid_rent_deducted).toBe(0);
    expect(res.body.settlement.refund_amount).toBe(40000);
  });

  it("deducts unpaid rent from the deposit automatically, computed server-side from the real ledger", async () => {
    const { owner, tenancyId } = await ownerWithAppTenant(10000, 50000);
    await request(app)
      .post(`/api/tenants/${tenancyId}/payments/manual`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ amount: 50000, type: "deposit" });

    // Give the tenant an unpaid rent balance via a real bill.
    const detail = await request(app).get(`/api/tenants/${tenancyId}`).set("Authorization", `Bearer ${owner.token}`);
    const propertyId = detail.body.property.id as string;
    await request(app)
      .post(`/api/properties/${propertyId}/monthly-charges`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ month: "2026-08", waterBill: 0, cleaningBill: 0, otherAmount: 0 }); // adds a 10000 rent bill, unpaid

    const res = await request(app)
      .post(`/api/tenants/${tenancyId}/moveout/settle`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ moveOutDate: "2026-08-31", deductions: [] });

    expect(res.body.settlement.deposit_held).toBe(50000);
    expect(res.body.settlement.unpaid_rent_deducted).toBe(10000);
    expect(res.body.settlement.refund_amount).toBe(40000);
  });

  it("applies itemized deductions on top of unpaid rent, exactly matching the worked example from the spec", async () => {
    const { owner, tenancyId } = await ownerWithAppTenant(10000, 50000);
    await request(app)
      .post(`/api/tenants/${tenancyId}/payments/manual`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ amount: 50000, type: "deposit" });

    const propRes = await request(app).get(`/api/tenants/${tenancyId}`).set("Authorization", `Bearer ${owner.token}`);
    const propertyId = propRes.body.property.id as string;
    await request(app)
      .post(`/api/properties/${propertyId}/monthly-charges`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ month: "2026-08", waterBill: 0, cleaningBill: 0, otherAmount: 0 }); // 10000 unpaid rent... but spec example wants 8000

    // Pay down 2000 so the outstanding rent is exactly 8000, matching the
    // worked example: 50000 - 8000 - 3500 - 1500 = 37000
    await request(app)
      .post(`/api/tenants/${tenancyId}/payments/manual`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ amount: 2000, type: "rent" });

    const res = await request(app)
      .post(`/api/tenants/${tenancyId}/moveout/settle`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({
        moveOutDate: "2026-08-31",
        deductions: [
          { label: "Wall damage — bedroom", amount: 3500 },
          { label: "Deep cleaning", amount: 1500 },
        ],
      });

    expect(res.body.settlement.unpaid_rent_deducted).toBe(8000);
    expect(res.body.settlement.refund_amount).toBe(37000);
  });

  it("never goes negative when deductions exceed the deposit held", async () => {
    const { owner, tenancyId } = await ownerWithAppTenant(10000, 5000);
    // No deposit ever paid in — depositCollected = 0
    const res = await request(app)
      .post(`/api/tenants/${tenancyId}/moveout/settle`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ moveOutDate: "2026-08-31", deductions: [{ label: "Damages", amount: 2000 }] });

    expect(res.body.settlement.refund_amount).toBe(0); // clamped, never negative
  });

  it("blocks a tenant from settling their own move-out", async () => {
    const { tenant, tenancyId } = await ownerWithAppTenant();
    const res = await request(app)
      .post(`/api/tenants/${tenancyId}/moveout/settle`)
      .set("Authorization", `Bearer ${tenant.token}`)
      .send({ moveOutDate: "2026-08-31", deductions: [] });
    expect(res.status).toBe(403);
  });

  it("rejects settling the same tenancy twice", async () => {
    const { owner, tenancyId } = await ownerWithAppTenant();
    const first = await request(app)
      .post(`/api/tenants/${tenancyId}/moveout/settle`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ moveOutDate: "2026-08-31", deductions: [] });
    expect(first.status).toBe(201);

    const second = await request(app)
      .post(`/api/tenants/${tenancyId}/moveout/settle`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ moveOutDate: "2026-09-01", deductions: [] });
    expect(second.status).toBe(409);
  });
});

describe("move-out: effects on the tenancy and unit", () => {
  it("archives the tenancy after settlement", async () => {
    const { owner, tenancyId } = await ownerWithAppTenant();
    await request(app)
      .post(`/api/tenants/${tenancyId}/moveout/settle`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ moveOutDate: "2026-08-31", deductions: [] });

    const detail = await request(app).get(`/api/tenants/${tenancyId}`).set("Authorization", `Bearer ${owner.token}`);
    expect(detail.body.tenancy.status).toBe("archived");
    expect(detail.body.tenancy.move_out_date).toBe("2026-08-31");
  });

  it("frees the unit for a new invite after settlement", async () => {
    const { owner, tenancyId } = await ownerWithAppTenant();
    const detail = await request(app).get(`/api/tenants/${tenancyId}`).set("Authorization", `Bearer ${owner.token}`);
    const unitId = detail.body.unit.id as string;

    await request(app)
      .post(`/api/tenants/${tenancyId}/moveout/settle`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ moveOutDate: "2026-08-31", deductions: [] });

    const newInvite = await request(app)
      .post(`/api/units/${unitId}/invites`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ name: "New Tenant", phone: nextPhone(), rentAmount: 11000, depositTarget: 40000, moveInDate: "2026-09-01" });
    expect(newInvite.status).toBe(201); // no "unit already occupied" conflict
  });

  it("the tenant retains read-only access to their settlement after archival", async () => {
    const { owner, tenant, tenancyId } = await ownerWithAppTenant();
    await request(app)
      .post(`/api/tenants/${tenancyId}/moveout/settle`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ moveOutDate: "2026-08-31", deductions: [{ label: "Cleaning", amount: 500 }] });

    const asTenant = await request(app)
      .get(`/api/tenants/${tenancyId}/moveout/settlement`)
      .set("Authorization", `Bearer ${tenant.token}`);
    expect(asTenant.status).toBe(200);
    expect(asTenant.body.deductions).toEqual([{ label: "Cleaning", amount: 500 }]);
  });
});

describe("move-out: past tenants archive (B16)", () => {
  it("lists archived tenancies for the owner, with settlement attached", async () => {
    const { owner, tenancyId } = await ownerWithAppTenant();
    await request(app)
      .post(`/api/tenants/${tenancyId}/moveout/settle`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ moveOutDate: "2026-08-31", deductions: [] });

    const list = await request(app).get("/api/tenants/archived").set("Authorization", `Bearer ${owner.token}`);
    expect(list.status).toBe(200);
    expect(list.body).toHaveLength(1);
    expect(list.body[0].name).toBe("Priya Nair");
    expect(list.body[0].settlement).not.toBeNull();
  });

  it("does not include still-active tenants in the archive", async () => {
    const { owner } = await ownerWithAppTenant(); // never settled
    const list = await request(app).get("/api/tenants/archived").set("Authorization", `Bearer ${owner.token}`);
    expect(list.body).toHaveLength(0);
  });

  it("the /tenants/archived route is not swallowed by /tenants/:id (route-order regression check)", async () => {
    const owner = await signUp("owner", "Fresh Owner");
    const res = await request(app).get("/api/tenants/archived").set("Authorization", `Bearer ${owner.token}`);
    // A buggy route order would hit GET /tenants/:id with id="archived" and
    // return 404 "Tenant not found" instead of an empty array here.
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
  });
});
