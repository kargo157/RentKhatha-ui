import { describe, it, expect, beforeAll } from "vitest";
import request from "supertest";
import type { Express } from "express";

let app: Express;

beforeAll(async () => {
  const { createApp } = await import("../src/index.js");
  app = createApp();
});

let phoneCounter = 9600000000;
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
    .send({
      name: "Sai Nilaya",
      address: "12/4 Kammanahalli",
      city: "Bengaluru",
      pincode: "560084",
      type: "building",
      unitCount,
      namingPattern: "numeric",
      numericStart: 101,
    });
  return { property: res.body.property, units: res.body.units as Array<{ id: string; label: string }> };
}

async function addOfflineTenant(
  ownerToken: string,
  unitId: string,
  overrides: Partial<{ name: string; phone: string; rentAmount: number; moveInDate: string; isPrimaryPayer: boolean }> = {}
) {
  const res = await request(app)
    .post(`/api/units/${unitId}/tenants/offline`)
    .set("Authorization", `Bearer ${ownerToken}`)
    .send({
      name: overrides.name ?? "Tenant",
      phone: overrides.phone ?? nextPhone(),
      rentAmount: overrides.rentAmount ?? 10000,
      depositTarget: 30000,
      moveInDate: overrides.moveInDate ?? "2026-01-01",
      isPrimaryPayer: overrides.isPrimaryPayer ?? true,
    });
  return res.body.tenancy;
}

describe("billing: split math", () => {
  it("splits evenly with no remainder across 8 occupied units", async () => {
    const owner = await signUp("owner", "Ramesh Reddy");
    const { property, units } = await makeBuilding(owner.token, 8);
    for (const u of units) {
      await addOfflineTenant(owner.token, u.id, { moveInDate: "2026-01-01" });
    }

    const preview = await request(app)
      .post(`/api/properties/${property.id}/monthly-charges/preview`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ month: "2026-08", waterBill: 3600, cleaningBill: 1600, otherAmount: 0 });

    expect(preview.status).toBe(200);
    expect(preview.body.occupiedUnitCount).toBe(8);
    // 3600/8=450 exact, 1600/8=200 exact — every unit should get exactly 650 combined
    expect(preview.body.lines.every((l: { waterShare: number; cleaningShare: number }) => l.waterShare === 450 && l.cleaningShare === 200)).toBe(true);
  });

  it("distributes a remainder with no rupee lost or invented", async () => {
    const owner = await signUp("owner", "Ramesh Reddy");
    const { property, units } = await makeBuilding(owner.token, 3);
    for (const u of units) {
      await addOfflineTenant(owner.token, u.id, { moveInDate: "2026-01-01" });
    }

    // 1000 / 3 = 333.33 -> base 333, remainder 1
    const preview = await request(app)
      .post(`/api/properties/${property.id}/monthly-charges/preview`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ month: "2026-08", waterBill: 1000, cleaningBill: 0, otherAmount: 0 });

    const shares = preview.body.lines.map((l: { waterShare: number }) => l.waterShare);
    const sum = shares.reduce((a: number, b: number) => a + b, 0);
    expect(sum).toBe(1000); // exact — no rupee lost or invented
    expect(shares.filter((s: number) => s === 334)).toHaveLength(1); // exactly one unit absorbs the remainder
    expect(shares.filter((s: number) => s === 333)).toHaveLength(2);
  });

  it("computes bill total as rent + water share + cleaning share + other share", async () => {
    const owner = await signUp("owner", "Ramesh Reddy");
    const { property, units } = await makeBuilding(owner.token, 2);
    await addOfflineTenant(owner.token, units[0].id, { rentAmount: 10000, moveInDate: "2026-01-01" });
    await addOfflineTenant(owner.token, units[1].id, { rentAmount: 12000, moveInDate: "2026-01-01" });

    const gen = await request(app)
      .post(`/api/properties/${property.id}/monthly-charges`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ month: "2026-08", waterBill: 900, cleaningBill: 400, otherAmount: 0 });

    expect(gen.status).toBe(201);
    const totals = gen.body.result.bills.map((b: { total: number }) => b.total).sort((a: number, b: number) => a - b);
    // unit1: 10000+450+200=10650, unit2: 12000+450+200=12650
    expect(totals).toEqual([10650, 12650]);
  });
});

describe("billing: occupancy rules", () => {
  it("excludes a unit whose tenant moves in after the target month", async () => {
    const owner = await signUp("owner", "Ramesh Reddy");
    const { property, units } = await makeBuilding(owner.token, 2);
    await addOfflineTenant(owner.token, units[0].id, { moveInDate: "2026-01-01" });
    await addOfflineTenant(owner.token, units[1].id, { moveInDate: "2026-09-15" }); // after August

    const preview = await request(app)
      .post(`/api/properties/${property.id}/monthly-charges/preview`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ month: "2026-08", waterBill: 800, cleaningBill: 0, otherAmount: 0 });

    expect(preview.body.occupiedUnitCount).toBe(1);
  });

  it("counts a unit as occupied if the tenancy overlaps any part of the month", async () => {
    const owner = await signUp("owner", "Ramesh Reddy");
    const { property, units } = await makeBuilding(owner.token, 2);
    await addOfflineTenant(owner.token, units[0].id, { moveInDate: "2026-01-01" }); // occupied well before August
    await addOfflineTenant(owner.token, units[1].id, { moveInDate: "2026-08-20" }); // moved in partway through August

    const preview = await request(app)
      .post(`/api/properties/${property.id}/monthly-charges/preview`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ month: "2026-08", waterBill: 900, cleaningBill: 0, otherAmount: 0 });

    // Both units overlap August at all, even though unit 2's tenant was
    // only there for the last 12 days — no proration, full share either way.
    expect(preview.body.occupiedUnitCount).toBe(2);
  });

  it("excludes a vacant unit with no tenancy at all", async () => {
    const owner = await signUp("owner", "Ramesh Reddy");
    const { property, units } = await makeBuilding(owner.token, 3);
    await addOfflineTenant(owner.token, units[0].id, { moveInDate: "2026-01-01" });
    await addOfflineTenant(owner.token, units[1].id, { moveInDate: "2026-01-01" });
    // units[2] stays vacant

    const preview = await request(app)
      .post(`/api/properties/${property.id}/monthly-charges/preview`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ month: "2026-08", waterBill: 600, cleaningBill: 0, otherAmount: 0 });

    expect(preview.body.occupiedUnitCount).toBe(2);
  });

  it("does not count a non-primary roommate as a second occupied unit", async () => {
    const owner = await signUp("owner", "Ramesh Reddy");
    const { property, units } = await makeBuilding(owner.token, 1);
    await addOfflineTenant(owner.token, units[0].id, { name: "Mohan Kumar", moveInDate: "2026-01-01", isPrimaryPayer: true });
    await addOfflineTenant(owner.token, units[0].id, {
      name: "Latha Kumar",
      moveInDate: "2026-01-01",
      isPrimaryPayer: false,
      rentAmount: 0,
    });

    const preview = await request(app)
      .post(`/api/properties/${property.id}/monthly-charges/preview`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ month: "2026-08", waterBill: 500, cleaningBill: 0, otherAmount: 0 });

    expect(preview.body.occupiedUnitCount).toBe(1);
    expect(preview.body.lines).toHaveLength(1);
  });

  it("refuses to generate bills for a month with zero occupied units", async () => {
    const owner = await signUp("owner", "Ramesh Reddy");
    const { property } = await makeBuilding(owner.token, 2); // no tenants added

    const res = await request(app)
      .post(`/api/properties/${property.id}/monthly-charges`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ month: "2026-08", waterBill: 500, cleaningBill: 0, otherAmount: 0 });

    expect(res.status).toBe(400);
  });
});

describe("billing: preview does not persist, generate does", () => {
  it("preview leaves no monthly_charges row behind", async () => {
    const owner = await signUp("owner", "Ramesh Reddy");
    const { property, units } = await makeBuilding(owner.token, 1);
    await addOfflineTenant(owner.token, units[0].id, { moveInDate: "2026-01-01" });

    await request(app)
      .post(`/api/properties/${property.id}/monthly-charges/preview`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ month: "2026-08", waterBill: 500, cleaningBill: 0, otherAmount: 0 });

    const check = await request(app)
      .get(`/api/properties/${property.id}/monthly-charges/2026-08`)
      .set("Authorization", `Bearer ${owner.token}`);
    expect(check.status).toBe(404);
  });

  it("generate persists the charge and makes bills retrievable per tenant", async () => {
    const owner = await signUp("owner", "Ramesh Reddy");
    const { property, units } = await makeBuilding(owner.token, 1);
    const tenancy = await addOfflineTenant(owner.token, units[0].id, { moveInDate: "2026-01-01" });

    await request(app)
      .post(`/api/properties/${property.id}/monthly-charges`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ month: "2026-08", waterBill: 500, cleaningBill: 200, otherAmount: 0 });

    const check = await request(app)
      .get(`/api/properties/${property.id}/monthly-charges/2026-08`)
      .set("Authorization", `Bearer ${owner.token}`);
    expect(check.status).toBe(200);
    expect(check.body.water_bill).toBe(500);

    const tenantBills = await request(app)
      .get(`/api/tenants/${tenancy.id}/bills`)
      .set("Authorization", `Bearer ${owner.token}`);
    expect(tenantBills.status).toBe(200);
    expect(tenantBills.body).toHaveLength(1);
    expect(tenantBills.body[0].total_amount).toBe(tenancy.rent_amount + 700);
  });
});

describe("billing: editing an already-generated bill", () => {
  it("re-running the same month with different amounts updates the bill and records an edit", async () => {
    const owner = await signUp("owner", "Ramesh Reddy");
    const { property, units } = await makeBuilding(owner.token, 1);
    const tenancy = await addOfflineTenant(owner.token, units[0].id, { moveInDate: "2026-01-01" });

    const first = await request(app)
      .post(`/api/properties/${property.id}/monthly-charges`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ month: "2026-08", waterBill: 500, cleaningBill: 200, otherAmount: 0 });
    expect(first.body.result.billsCreated).toBe(1);
    expect(first.body.result.billsUpdated).toBe(0);
    const billId = first.body.result.bills[0].billId;

    const second = await request(app)
      .post(`/api/properties/${property.id}/monthly-charges`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ month: "2026-08", waterBill: 450, cleaningBill: 200, otherAmount: 0 }); // water corrected down
    expect(second.body.result.billsCreated).toBe(0);
    expect(second.body.result.billsUpdated).toBe(1);
    expect(second.body.result.bills[0].billId).toBe(billId); // same bill, not a duplicate

    const detail = await request(app)
      .get(`/api/bills/${billId}`)
      .set("Authorization", `Bearer ${owner.token}`);
    expect(detail.status).toBe(200);
    expect(detail.body.bill.water_share).toBe(450);
    expect(detail.body.bill.edited_at).not.toBeNull();
    expect(detail.body.edits).toHaveLength(1);
    expect(detail.body.edits[0]).toMatchObject({ field: "water_share", old_value: 500, new_value: 450 });

    void tenancy;
  });

  it("does not record an edit when re-running with identical amounts", async () => {
    const owner = await signUp("owner", "Ramesh Reddy");
    const { property, units } = await makeBuilding(owner.token, 1);
    await addOfflineTenant(owner.token, units[0].id, { moveInDate: "2026-01-01" });

    await request(app)
      .post(`/api/properties/${property.id}/monthly-charges`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ month: "2026-08", waterBill: 500, cleaningBill: 200, otherAmount: 0 });
    const second = await request(app)
      .post(`/api/properties/${property.id}/monthly-charges`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ month: "2026-08", waterBill: 500, cleaningBill: 200, otherAmount: 0 });

    expect(second.body.result.bills[0].wasEdit).toBe(false);
  });
});

describe("billing: access control", () => {
  it("lets the tenant view their own bill but blocks other tenants", async () => {
    const owner = await signUp("owner", "Ramesh Reddy");
    const { property, units } = await makeBuilding(owner.token, 1);
    const tenantPhone = nextPhone();

    const invRes = await request(app)
      .post(`/api/units/${units[0].id}/invites`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ name: "Fatima Sheikh", phone: tenantPhone, rentAmount: 10000, depositTarget: 30000, moveInDate: "2026-01-01" });
    const tenant = await signUp("tenant", "Fatima Sheikh", tenantPhone);
    const accepted = await request(app)
      .post(`/api/invites/${invRes.body.invite.token}/accept`)
      .set("Authorization", `Bearer ${tenant.token}`);
    const tenancyId = accepted.body.tenancy.id as string;

    await request(app)
      .post(`/api/properties/${property.id}/monthly-charges`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ month: "2026-08", waterBill: 400, cleaningBill: 0, otherAmount: 0 });

    const ownBills = await request(app)
      .get(`/api/tenants/${tenancyId}/bills`)
      .set("Authorization", `Bearer ${tenant.token}`);
    expect(ownBills.status).toBe(200);
    expect(ownBills.body).toHaveLength(1);

    const stranger = await signUp("tenant", "Random Person");
    const strangerView = await request(app)
      .get(`/api/tenants/${tenancyId}/bills`)
      .set("Authorization", `Bearer ${stranger.token}`);
    expect(strangerView.status).toBe(404);
  });
});
