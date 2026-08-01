import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import request from "supertest";
import type { Express } from "express";

let app: Express;

beforeAll(async () => {
  const { createApp } = await import("../src/index.js");
  app = createApp();
});

let phoneCounter = 9400000000;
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

async function makeBuilding(ownerToken: string, unitCount: number, name = "Sai Nilaya") {
  const res = await request(app)
    .post("/api/properties")
    .set("Authorization", `Bearer ${ownerToken}`)
    .send({ name, address: "A", city: "Bengaluru", pincode: "560084", type: "building", unitCount, namingPattern: "numeric" });
  return { property: res.body.property, units: res.body.units as Array<{ id: string; label: string }> };
}

async function addOfflineTenant(ownerToken: string, unitId: string, name: string, rentAmount = 10000) {
  const res = await request(app)
    .post(`/api/units/${unitId}/tenants/offline`)
    .set("Authorization", `Bearer ${ownerToken}`)
    .send({ name, phone: nextPhone(), rentAmount, depositTarget: 30000, moveInDate: MOVE_IN_DATE });
  return res.body.tenancy;
}

async function generateCharges(ownerToken: string, propertyId: string, month: string) {
  return request(app)
    .post(`/api/properties/${propertyId}/monthly-charges`)
    .set("Authorization", `Bearer ${ownerToken}`)
    .send({ month, waterBill: 0, cleaningBill: 0, otherAmount: 0 });
}

// Months are derived from the clock so the suite stays green whenever it runs.
// Set the day to 1 before shifting so month-end dates can't roll over (adding a
// month to 31 Mar would otherwise land in May).
function monthOffset(delta: number): string {
  const d = new Date();
  d.setDate(1);
  d.setMonth(d.getMonth() + delta);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

const CURRENT_MONTH = monthOffset(0); // what the dashboard falls back to
// Rent is due on the 5th, so the *current* month only becomes overdue midway
// through it. Any month already past is unconditionally overdue — which makes
// last month the reliable choice here, on every day of the year.
const PAST_DUE_MONTH = monthOffset(-1); // overdue if unpaid
const NOT_YET_DUE_MONTH = monthOffset(2); // clearly future -> awaiting if unpaid
// Well before any month under test, so every tenant counts as occupied.
const MOVE_IN_DATE = `${monthOffset(-6)}-01`;

describe("dashboard: empty state", () => {
  it("returns all zeros for an owner with no properties", async () => {
    const owner = await signUp("owner", "New Owner");
    const res = await request(app).get("/api/dashboard").set("Authorization", `Bearer ${owner.token}`);
    expect(res.status).toBe(200);
    expect(res.body.expected).toBe(0);
    expect(res.body.collected).toBe(0);
    expect(res.body.outstanding).toBe(0);
    expect(res.body.overdue).toHaveLength(0);
    expect(res.body.properties).toHaveLength(0);
  });

  it("defaults to the current month when none is given", async () => {
    const owner = await signUp("owner", "New Owner");
    const res = await request(app).get("/api/dashboard").set("Authorization", `Bearer ${owner.token}`);
    expect(res.body.month).toBe(CURRENT_MONTH);
  });
});

describe("dashboard: aggregation", () => {
  it("computes expected, collected, and outstanding correctly", async () => {
    const owner = await signUp("owner", "Ramesh Reddy");
    const { property, units } = await makeBuilding(owner.token, 2);
    const t1 = await addOfflineTenant(owner.token, units[0].id, "Vikram Rao", 10000);
    const t2 = await addOfflineTenant(owner.token, units[1].id, "Priya Nair", 8000);

    // CURRENT_MONTH, not PAST_DUE_MONTH: "collected" buckets a payment by
    // when it was actually recorded (now), regardless of which month's bill
    // it's paying off. Billing last month's rent but recording the payment
    // today would put the bill in PAST_DUE_MONTH and the payment in
    // CURRENT_MONTH, so the two would never land in the same dashboard query.
    await generateCharges(owner.token, property.id, CURRENT_MONTH);
    // t1 pays in full, t2 pays nothing
    await request(app)
      .post(`/api/tenants/${t1.id}/payments/manual`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ amount: 10000, type: "rent" });

    const res = await request(app)
      .get(`/api/dashboard?month=${CURRENT_MONTH}`)
      .set("Authorization", `Bearer ${owner.token}`);

    expect(res.body.expected).toBe(18000);
    expect(res.body.collected).toBe(10000);
    expect(res.body.outstanding).toBe(8000);
  });

  it("headline outstanding includes opening balances, so it always matches the tenant rows below it", async () => {
    const owner = await signUp("owner", "Ramesh Reddy");
    const { property, units } = await makeBuilding(owner.token, 1);
    // An existing tenant imported with an opening balance of 9150, then
    // billed 10000 for the month -> really owes 19150, not just 10000.
    await request(app)
      .post(`/api/units/${units[0].id}/tenants/offline`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({
        name: "Deepa Iyer",
        phone: nextPhone(),
        rentAmount: 10000,
        depositTarget: 30000,
        moveInDate: "2024-09-14",
        openingBalance: 9150,
      });
    await generateCharges(owner.token, property.id, PAST_DUE_MONTH);

    const res = await request(app)
      .get(`/api/dashboard?month=${PAST_DUE_MONTH}`)
      .set("Authorization", `Bearer ${owner.token}`);

    const rowTotal = [...res.body.overdue, ...res.body.awaiting].reduce(
      (sum: number, t: { rentBalance: number }) => sum + t.rentBalance,
      0
    );
    expect(res.body.outstanding).toBe(19150);
    expect(res.body.outstanding).toBe(rowTotal); // headline reconciles with the list
    expect(res.body.properties[0].outstanding).toBe(rowTotal); // and with the property summary
  });

  it("buckets an unpaid past-due-date tenant as overdue", async () => {
    const owner = await signUp("owner", "Ramesh Reddy");
    const { property, units } = await makeBuilding(owner.token, 1);
    await addOfflineTenant(owner.token, units[0].id, "Vikram Rao", 10000);
    await generateCharges(owner.token, property.id, PAST_DUE_MONTH);

    const res = await request(app)
      .get(`/api/dashboard?month=${PAST_DUE_MONTH}`)
      .set("Authorization", `Bearer ${owner.token}`);

    expect(res.body.overdue).toHaveLength(1);
    expect(res.body.overdue[0].name).toBe("Vikram Rao");
    expect(res.body.awaiting).toHaveLength(0);
  });

  it("buckets an unpaid not-yet-due tenant as awaiting, not overdue", async () => {
    const owner = await signUp("owner", "Ramesh Reddy");
    const { property, units } = await makeBuilding(owner.token, 1);
    await addOfflineTenant(owner.token, units[0].id, "Fatima Sheikh", 12500);
    await generateCharges(owner.token, property.id, NOT_YET_DUE_MONTH);

    const res = await request(app)
      .get(`/api/dashboard?month=${NOT_YET_DUE_MONTH}`)
      .set("Authorization", `Bearer ${owner.token}`);

    expect(res.body.awaiting).toHaveLength(1);
    expect(res.body.awaiting[0].name).toBe("Fatima Sheikh");
    expect(res.body.overdue).toHaveLength(0);
  });

  it("excludes a fully-paid tenant from both overdue and awaiting", async () => {
    const owner = await signUp("owner", "Ramesh Reddy");
    const { property, units } = await makeBuilding(owner.token, 1);
    const t = await addOfflineTenant(owner.token, units[0].id, "Sneha Kulkarni", 10000);
    await generateCharges(owner.token, property.id, PAST_DUE_MONTH);
    await request(app)
      .post(`/api/tenants/${t.id}/payments/manual`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ amount: 10000, type: "rent" });

    const res = await request(app)
      .get(`/api/dashboard?month=${PAST_DUE_MONTH}`)
      .set("Authorization", `Bearer ${owner.token}`);

    expect(res.body.overdue).toHaveLength(0);
    expect(res.body.awaiting).toHaveLength(0);
  });

  it("sorts overdue tenants by balance, largest first", async () => {
    const owner = await signUp("owner", "Ramesh Reddy");
    const { property, units } = await makeBuilding(owner.token, 2);
    await addOfflineTenant(owner.token, units[0].id, "Small Balance", 5000);
    await addOfflineTenant(owner.token, units[1].id, "Big Balance", 15000);
    await generateCharges(owner.token, property.id, PAST_DUE_MONTH);

    const res = await request(app)
      .get(`/api/dashboard?month=${PAST_DUE_MONTH}`)
      .set("Authorization", `Bearer ${owner.token}`);

    expect(res.body.overdue.map((o: { name: string }) => o.name)).toEqual(["Big Balance", "Small Balance"]);
  });

  it("reflects pendingReviewCount from real submitted screenshots", async () => {
    const owner = await signUp("owner", "Ramesh Reddy");
    const { units } = await makeBuilding(owner.token, 1);
    const tenantPhone = nextPhone();
    const invRes = await request(app)
      .post(`/api/units/${units[0].id}/invites`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ name: "Deepa Iyer", phone: tenantPhone, rentAmount: 9000, depositTarget: 20000, moveInDate: "2026-01-01" });
    const tenant = await signUp("tenant", "Deepa Iyer", tenantPhone);
    const accepted = await request(app)
      .post(`/api/invites/${invRes.body.invite.token}/accept`)
      .set("Authorization", `Bearer ${tenant.token}`);

    await request(app)
      .post(`/api/tenants/${accepted.body.tenancy.id}/payments/screenshot`)
      .set("Authorization", `Bearer ${tenant.token}`)
      .send({ amount: 9000, type: "rent", proofUrl: "local://a.jpg" });

    const res = await request(app).get("/api/dashboard").set("Authorization", `Bearer ${owner.token}`);
    expect(res.body.pendingReviewCount).toBe(1);
  });

  it("groups collected and outstanding correctly per property", async () => {
    const owner = await signUp("owner", "Ramesh Reddy");
    const { property: propA, units: unitsA } = await makeBuilding(owner.token, 1, "Sai Nilaya");
    const { property: propB, units: unitsB } = await makeBuilding(owner.token, 1, "Green Court");
    const tA = await addOfflineTenant(owner.token, unitsA[0].id, "Tenant A", 10000);
    await addOfflineTenant(owner.token, unitsB[0].id, "Tenant B", 9000);

    // CURRENT_MONTH: see the comment in the aggregation test above — a
    // payment recorded now can't land in a dashboard query for a past month.
    await generateCharges(owner.token, propA.id, CURRENT_MONTH);
    await generateCharges(owner.token, propB.id, CURRENT_MONTH);
    await request(app)
      .post(`/api/tenants/${tA.id}/payments/manual`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ amount: 10000, type: "rent" });

    const res = await request(app)
      .get(`/api/dashboard?month=${CURRENT_MONTH}`)
      .set("Authorization", `Bearer ${owner.token}`);

    const byName = (name: string) => res.body.properties.find((p: { name: string }) => p.name === name);
    expect(byName("Sai Nilaya").collected).toBe(10000);
    expect(byName("Sai Nilaya").outstanding).toBe(0);
    expect(byName("Green Court").collected).toBe(0);
    expect(byName("Green Court").outstanding).toBe(9000);
  });

  it("reports occupiedCount separately from unitCount, ignoring vacant units", async () => {
    const owner = await signUp("owner", "Ramesh Reddy");
    const { property, units } = await makeBuilding(owner.token, 3);
    await addOfflineTenant(owner.token, units[0].id, "Only Tenant", 10000);
    // units[1] and units[2] stay vacant

    const res = await request(app).get(`/api/dashboard?month=${PAST_DUE_MONTH}`).set("Authorization", `Bearer ${owner.token}`);
    const summary = res.body.properties.find((p: { propertyId: string }) => p.propertyId === property.id);
    expect(summary.unitCount).toBe(3);
    expect(summary.occupiedCount).toBe(1);
  });
});

describe("dashboard: access control", () => {
  it("is owner-only", async () => {
    const tenant = await signUp("tenant", "Some Tenant");
    const res = await request(app).get("/api/dashboard").set("Authorization", `Bearer ${tenant.token}`);
    expect(res.status).toBe(403);
  });

  it("never mixes one owner's numbers into another owner's dashboard", async () => {
    const owner1 = await signUp("owner", "Ramesh Reddy");
    const owner2 = await signUp("owner", "Sunita Rao");
    const { property, units } = await makeBuilding(owner1.token, 1);
    await addOfflineTenant(owner1.token, units[0].id, "Owner1 Tenant", 10000);
    await generateCharges(owner1.token, property.id, PAST_DUE_MONTH);

    const res = await request(app)
      .get(`/api/dashboard?month=${PAST_DUE_MONTH}`)
      .set("Authorization", `Bearer ${owner2.token}`);
    expect(res.body.expected).toBe(0);
    expect(res.body.properties).toHaveLength(0);
  });

  it("rejects a malformed month parameter", async () => {
    const owner = await signUp("owner", "Ramesh Reddy");
    const res = await request(app).get("/api/dashboard?month=not-a-month").set("Authorization", `Bearer ${owner.token}`);
    expect(res.status).toBe(400);
  });
});

// Regression: payments are timestamped in UTC (nowIso()), but "month" is a
// local-calendar concept everywhere else (currentMonth(), isPastDueDate()).
// This freezes the clock at 2026-08-01T00:30 IST — 2026-07-31T19:00Z — the
// exact instant that reproduced the bug: a payment made moments ago sat in
// UTC-July while every local-time computation had already rolled to August,
// so the current month showed 0 collected until 5:30am UTC caught up.
describe("dashboard: month bucketing across the UTC/local day boundary", () => {
  const originalTz = process.env.TZ;
  const FROZEN_LOCAL_MIDNIGHT_CROSSING = new Date("2026-07-31T19:00:00.000Z");

  beforeAll(() => {
    process.env.TZ = "Asia/Kolkata";
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(FROZEN_LOCAL_MIDNIGHT_CROSSING);
  });

  afterAll(() => {
    vi.useRealTimers();
    process.env.TZ = originalTz;
  });

  it("counts a just-recorded payment as collected in the local current month, not the UTC one", async () => {
    const owner = await signUp("owner", "Ramesh Reddy");
    const { units } = await makeBuilding(owner.token, 1);
    const t = await addOfflineTenant(owner.token, units[0].id, "Vikram Rao", 10000);

    // Recorded "just now" under the frozen clock -> created_at stores the UTC
    // instant 2026-07-31T19:00Z, which is 1 Aug in IST but still 31 Jul in UTC.
    await request(app)
      .post(`/api/tenants/${t.id}/payments/manual`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ amount: 10000, type: "rent" });

    // No ?month= given -> the route's own currentMonth() fallback, computed
    // from the same frozen local clock, so this exercises the full path a
    // client hits when it doesn't pass an explicit month either.
    const res = await request(app).get("/api/dashboard").set("Authorization", `Bearer ${owner.token}`);
    expect(res.body.month).toBe("2026-08");
    expect(res.body.collected).toBe(10000);
  });

  it("agrees with an explicit ?month= the client computed from its own local clock", async () => {
    const owner = await signUp("owner", "Ramesh Reddy");
    const { units } = await makeBuilding(owner.token, 1);
    const t = await addOfflineTenant(owner.token, units[0].id, "Priya Nair", 8000);

    await request(app)
      .post(`/api/tenants/${t.id}/payments/manual`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ amount: 8000, type: "rent" });

    const august = await request(app)
      .get("/api/dashboard?month=2026-08")
      .set("Authorization", `Bearer ${owner.token}`);
    expect(august.body.collected).toBe(8000);

    // The UTC-bucketed month must NOT also see it — otherwise the fix would
    // just be double-counting rather than correctly re-bucketing.
    const july = await request(app)
      .get("/api/dashboard?month=2026-07")
      .set("Authorization", `Bearer ${owner.token}`);
    expect(july.body.collected).toBe(0);
  });
});
