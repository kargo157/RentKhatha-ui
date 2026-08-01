import { describe, it, expect, beforeAll } from "vitest";
import request from "supertest";
import type { Express } from "express";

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

// Sets up: an owner, a building with one unit, and an app-connected tenant
// (via invite/accept) occupying it — the common fixture most tests need.
async function ownerWithAppTenant(rentAmount = 10000, depositTarget = 30000) {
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
    .send({ name: "Vikram Rao", phone: tenantPhone, rentAmount, depositTarget, moveInDate: "2026-01-01" });
  const tenant = await signUp("tenant", "Vikram Rao", tenantPhone);
  const accepted = await request(app)
    .post(`/api/invites/${invRes.body.invite.token}/accept`)
    .set("Authorization", `Bearer ${tenant.token}`);

  return { owner, tenant, tenancyId: accepted.body.tenancy.id as string, property: propRes.body.property };
}

async function ledgerFor(ownerToken: string, tenancyId: string) {
  const res = await request(app).get(`/api/tenants/${tenancyId}`).set("Authorization", `Bearer ${ownerToken}`);
  return res.body.ledger as { rentBalance: number; depositCollected: number; depositRemaining: number };
}

describe("manual payments (owner)", () => {
  it("records a manual payment and it is immediately approved", async () => {
    const { owner, tenancyId } = await ownerWithAppTenant();
    const res = await request(app)
      .post(`/api/tenants/${tenancyId}/payments/manual`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ amount: 5000, type: "rent", note: "Cash" });

    expect(res.status).toBe(201);
    expect(res.body.status).toBe("approved");
    expect(res.body.method).toBe("manual");
  });

  it("reduces the tenant's rent balance once billed", async () => {
    const { owner, tenancyId, property } = await ownerWithAppTenant(10000);
    await request(app)
      .post(`/api/properties/${property.id}/monthly-charges`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ month: "2026-08", waterBill: 0, cleaningBill: 0, otherAmount: 0 });

    const before = await ledgerFor(owner.token, tenancyId);
    expect(before.rentBalance).toBe(10000);

    await request(app)
      .post(`/api/tenants/${tenancyId}/payments/manual`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ amount: 4000, type: "rent" });

    const after = await ledgerFor(owner.token, tenancyId);
    expect(after.rentBalance).toBe(6000); // partial payment supported
  });

  it("blocks a tenant from recording their own manual payment", async () => {
    const { tenant, tenancyId } = await ownerWithAppTenant();
    const res = await request(app)
      .post(`/api/tenants/${tenancyId}/payments/manual`)
      .set("Authorization", `Bearer ${tenant.token}`)
      .send({ amount: 5000, type: "rent" });
    expect(res.status).toBe(403);
  });

  it("blocks a different owner from recording a payment on a tenancy they don't own", async () => {
    const { tenancyId } = await ownerWithAppTenant();
    const stranger = await signUp("owner", "Someone Else");
    const res = await request(app)
      .post(`/api/tenants/${tenancyId}/payments/manual`)
      .set("Authorization", `Bearer ${stranger.token}`)
      .send({ amount: 5000, type: "rent" });
    expect(res.status).toBe(404); // stranger shouldn't even learn the tenancy exists
  });

  it("rejects a non-positive amount", async () => {
    const { owner, tenancyId } = await ownerWithAppTenant();
    const res = await request(app)
      .post(`/api/tenants/${tenancyId}/payments/manual`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ amount: 0, type: "rent" });
    expect(res.status).toBe(400);
  });

  it("applies a deposit payment to depositCollected, not rentBalance", async () => {
    const { owner, tenancyId } = await ownerWithAppTenant(10000, 40000);
    await request(app)
      .post(`/api/tenants/${tenancyId}/payments/manual`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ amount: 15000, type: "deposit" });

    const ledger = await ledgerFor(owner.token, tenancyId);
    expect(ledger.depositCollected).toBe(15000);
    expect(ledger.depositRemaining).toBe(25000);
    expect(ledger.rentBalance).toBe(0); // untouched by a deposit payment
  });
});

describe("mock Razorpay payments (tenant)", () => {
  it("lets the tenant pay and it is immediately approved", async () => {
    const { tenant, tenancyId } = await ownerWithAppTenant();
    const res = await request(app)
      .post(`/api/tenants/${tenancyId}/payments/razorpay/mock`)
      .set("Authorization", `Bearer ${tenant.token}`)
      .send({ amount: 10000, type: "rent" });

    expect(res.status).toBe(201);
    expect(res.body.status).toBe("approved");
    expect(res.body.method).toBe("razorpay");
  });

  it("blocks a different tenant from paying on someone else's tenancy", async () => {
    const { tenancyId } = await ownerWithAppTenant();
    const stranger = await signUp("tenant", "Random Person");
    const res = await request(app)
      .post(`/api/tenants/${tenancyId}/payments/razorpay/mock`)
      .set("Authorization", `Bearer ${stranger.token}`)
      .send({ amount: 10000, type: "rent" });
    expect(res.status).toBe(404);
  });

  it("blocks the owner from using the tenant-only payment endpoint", async () => {
    const { owner, tenancyId } = await ownerWithAppTenant();
    const res = await request(app)
      .post(`/api/tenants/${tenancyId}/payments/razorpay/mock`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ amount: 10000, type: "rent" });
    expect(res.status).toBe(403);
  });

  it("allows a partial payment (less than the full balance)", async () => {
    const { owner, tenant, tenancyId, property } = await ownerWithAppTenant(10650);
    await request(app)
      .post(`/api/properties/${property.id}/monthly-charges`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ month: "2026-08", waterBill: 0, cleaningBill: 0, otherAmount: 0 });

    await request(app)
      .post(`/api/tenants/${tenancyId}/payments/razorpay/mock`)
      .set("Authorization", `Bearer ${tenant.token}`)
      .send({ amount: 5650, type: "rent" });

    const ledger = await ledgerFor(owner.token, tenancyId);
    expect(ledger.rentBalance).toBe(5000);
  });
});

describe("screenshot proof + review queue", () => {
  it("a submitted screenshot starts pending_review and does not affect the balance yet", async () => {
    const { owner, tenant, tenancyId, property } = await ownerWithAppTenant(10000);
    await request(app)
      .post(`/api/properties/${property.id}/monthly-charges`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ month: "2026-08", waterBill: 0, cleaningBill: 0, otherAmount: 0 });

    const submit = await request(app)
      .post(`/api/tenants/${tenancyId}/payments/screenshot`)
      .set("Authorization", `Bearer ${tenant.token}`)
      .send({ amount: 5000, type: "rent", proofUrl: "local://uploads/proof123.jpg", note: "Paid via GPay" });
    expect(submit.status).toBe(201);
    expect(submit.body.status).toBe("pending_review");

    const ledger = await ledgerFor(owner.token, tenancyId);
    expect(ledger.rentBalance).toBe(10000); // unaffected until approved
  });

  it("shows up in the owner's review queue, oldest first", async () => {
    const { owner, tenant, tenancyId } = await ownerWithAppTenant();
    await request(app)
      .post(`/api/tenants/${tenancyId}/payments/screenshot`)
      .set("Authorization", `Bearer ${tenant.token}`)
      .send({ amount: 3000, type: "rent", proofUrl: "local://a.jpg" });
    await request(app)
      .post(`/api/tenants/${tenancyId}/payments/screenshot`)
      .set("Authorization", `Bearer ${tenant.token}`)
      .send({ amount: 2000, type: "rent", proofUrl: "local://b.jpg" });

    const queue = await request(app).get("/api/reviews").set("Authorization", `Bearer ${owner.token}`);
    expect(queue.status).toBe(200);
    expect(queue.body).toHaveLength(2);
    expect(queue.body[0].amount).toBe(3000); // submitted first
    expect(queue.body[0].tenantName).toBe("Vikram Rao");
  });

  it("approving moves the balance and removes it from the queue", async () => {
    const { owner, tenant, tenancyId, property } = await ownerWithAppTenant(10000);
    await request(app)
      .post(`/api/properties/${property.id}/monthly-charges`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ month: "2026-08", waterBill: 0, cleaningBill: 0, otherAmount: 0 });

    const submit = await request(app)
      .post(`/api/tenants/${tenancyId}/payments/screenshot`)
      .set("Authorization", `Bearer ${tenant.token}`)
      .send({ amount: 5000, type: "rent", proofUrl: "local://a.jpg" });

    const approve = await request(app)
      .post(`/api/payments/${submit.body.id}/approve`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({});
    expect(approve.status).toBe(200);
    expect(approve.body.status).toBe("approved");

    const ledger = await ledgerFor(owner.token, tenancyId);
    expect(ledger.rentBalance).toBe(5000);

    const queue = await request(app).get("/api/reviews").set("Authorization", `Bearer ${owner.token}`);
    expect(queue.body).toHaveLength(0);
  });

  it("approving at a different amount uses the override, not the claimed amount", async () => {
    const { owner, tenant, tenancyId, property } = await ownerWithAppTenant(10000);
    await request(app)
      .post(`/api/properties/${property.id}/monthly-charges`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ month: "2026-08", waterBill: 0, cleaningBill: 0, otherAmount: 0 });

    const submit = await request(app)
      .post(`/api/tenants/${tenancyId}/payments/screenshot`)
      .set("Authorization", `Bearer ${tenant.token}`)
      .send({ amount: 5000, type: "rent", proofUrl: "local://a.jpg" }); // tenant claimed 5000

    // Screenshot actually showed 500, not 5000 — owner corrects it on approval
    const approve = await request(app)
      .post(`/api/payments/${submit.body.id}/approve`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ amount: 500 });
    expect(approve.body.amount).toBe(500);

    const ledger = await ledgerFor(owner.token, tenancyId);
    expect(ledger.rentBalance).toBe(9500);
  });

  it("rejecting requires a reason and leaves the balance untouched", async () => {
    const { owner, tenant, tenancyId, property } = await ownerWithAppTenant(10000);
    await request(app)
      .post(`/api/properties/${property.id}/monthly-charges`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ month: "2026-08", waterBill: 0, cleaningBill: 0, otherAmount: 0 });

    const submit = await request(app)
      .post(`/api/tenants/${tenancyId}/payments/screenshot`)
      .set("Authorization", `Bearer ${tenant.token}`)
      .send({ amount: 5000, type: "rent", proofUrl: "local://a.jpg" });

    const noReason = await request(app)
      .post(`/api/payments/${submit.body.id}/reject`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({});
    expect(noReason.status).toBe(400);

    const reject = await request(app)
      .post(`/api/payments/${submit.body.id}/reject`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ reason: "Screenshot shows ₹500, not ₹5,000." });
    expect(reject.status).toBe(200);
    expect(reject.body.status).toBe("rejected");
    expect(reject.body.rejection_note).toMatch(/500/);

    const ledger = await ledgerFor(owner.token, tenancyId);
    expect(ledger.rentBalance).toBe(10000); // rejected payment never counted
  });

  it("cannot approve or reject a payment that was already reviewed", async () => {
    const { owner, tenant, tenancyId } = await ownerWithAppTenant();
    const submit = await request(app)
      .post(`/api/tenants/${tenancyId}/payments/screenshot`)
      .set("Authorization", `Bearer ${tenant.token}`)
      .send({ amount: 5000, type: "rent", proofUrl: "local://a.jpg" });

    await request(app).post(`/api/payments/${submit.body.id}/approve`).set("Authorization", `Bearer ${owner.token}`).send({});
    const again = await request(app)
      .post(`/api/payments/${submit.body.id}/approve`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({});
    expect(again.status).toBe(409);
  });

  it("blocks the tenant from approving their own submission", async () => {
    const { tenant, tenancyId } = await ownerWithAppTenant();
    const submit = await request(app)
      .post(`/api/tenants/${tenancyId}/payments/screenshot`)
      .set("Authorization", `Bearer ${tenant.token}`)
      .send({ amount: 5000, type: "rent", proofUrl: "local://a.jpg" });

    const res = await request(app)
      .post(`/api/payments/${submit.body.id}/approve`)
      .set("Authorization", `Bearer ${tenant.token}`)
      .send({});
    expect(res.status).toBe(403);
  });

  it("blocks a different owner from approving a payment they don't own (404, to avoid confirming the tenant exists)", async () => {
    const { tenant, tenancyId } = await ownerWithAppTenant();
    const submit = await request(app)
      .post(`/api/tenants/${tenancyId}/payments/screenshot`)
      .set("Authorization", `Bearer ${tenant.token}`)
      .send({ amount: 5000, type: "rent", proofUrl: "local://a.jpg" });

    const stranger = await signUp("owner", "Someone Else");
    const res = await request(app)
      .post(`/api/payments/${submit.body.id}/approve`)
      .set("Authorization", `Bearer ${stranger.token}`)
      .send({});
    expect(res.status).toBe(404);
  });
});

describe("payment history", () => {
  it("lists a tenant's payments newest first, and both owner and tenant can view it", async () => {
    const { owner, tenant, tenancyId } = await ownerWithAppTenant();
    await request(app)
      .post(`/api/tenants/${tenancyId}/payments/manual`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ amount: 3000, type: "rent" });
    await request(app)
      .post(`/api/tenants/${tenancyId}/payments/razorpay/mock`)
      .set("Authorization", `Bearer ${tenant.token}`)
      .send({ amount: 2000, type: "rent" });

    const asOwner = await request(app).get(`/api/tenants/${tenancyId}/payments`).set("Authorization", `Bearer ${owner.token}`);
    const asTenant = await request(app).get(`/api/tenants/${tenancyId}/payments`).set("Authorization", `Bearer ${tenant.token}`);
    expect(asOwner.body).toHaveLength(2);
    expect(asTenant.body).toHaveLength(2);
    expect(asOwner.body[0].amount).toBe(2000); // most recent first
  });
});
