import { describe, it, expect, beforeAll } from "vitest";
import request from "supertest";
import type { Express } from "express";

let app: Express;

beforeAll(async () => {
  const { createApp } = await import("../src/index.js");
  app = createApp();
});

let phoneCounter = 9800000000;
async function signUp(app: Express, role: "owner" | "tenant", name = "Test User") {
  const phone = String(phoneCounter++);
  const otpRes = await request(app).post("/api/auth/otp/request").send({ phone });
  const code = otpRes.body.devCode as string;
  const res = await request(app).post("/api/auth/otp/verify").send({ phone, code, name, role });
  return { token: res.body.token as string, userId: res.body.user.id as string, phone };
}

describe("properties: creation", () => {
  it("rejects requests with no auth token", async () => {
    const res = await request(app).post("/api/properties").send({
      name: "Sai Nilaya",
      address: "12/4 Kammanahalli",
      city: "Bengaluru",
      pincode: "560084",
      type: "building",
      unitCount: 8,
    });
    expect(res.status).toBe(401);
  });

  it("rejects a tenant trying to create a property", async () => {
    const { token } = await signUp(app, "tenant");
    const res = await request(app)
      .post("/api/properties")
      .set("Authorization", `Bearer ${token}`)
      .send({
        name: "Sai Nilaya",
        address: "12/4 Kammanahalli",
        city: "Bengaluru",
        pincode: "560084",
        type: "building",
        unitCount: 8,
      });
    expect(res.status).toBe(403);
  });

  it("creates a standalone house with exactly one implicit unit", async () => {
    const { token } = await signUp(app, "owner");
    const res = await request(app)
      .post("/api/properties")
      .set("Authorization", `Bearer ${token}`)
      .send({
        name: "Chittoor House",
        address: "3 Gandhi Road",
        city: "Chittoor",
        pincode: "517001",
        type: "standalone",
      });
    expect(res.status).toBe(201);
    expect(res.body.units).toHaveLength(1);
  });

  it("rejects a building with no unitCount", async () => {
    const { token } = await signUp(app, "owner");
    const res = await request(app)
      .post("/api/properties")
      .set("Authorization", `Bearer ${token}`)
      .send({ name: "Green Court", address: "HSR", city: "Bengaluru", pincode: "560102", type: "building" });
    expect(res.status).toBe(400);
  });

  it("bulk-generates numeric unit labels starting from the given value", async () => {
    const { token } = await signUp(app, "owner");
    const res = await request(app)
      .post("/api/properties")
      .set("Authorization", `Bearer ${token}`)
      .send({
        name: "Sai Nilaya",
        address: "12/4 Kammanahalli",
        city: "Bengaluru",
        pincode: "560084",
        type: "building",
        unitCount: 8,
        namingPattern: "numeric",
        numericStart: 101,
      });
    expect(res.status).toBe(201);
    const labels = res.body.units.map((u: { label: string }) => u.label);
    expect(labels).toEqual(["101", "102", "103", "104", "105", "106", "107", "108"]);
  });

  it("bulk-generates alpha unit labels", async () => {
    const { token } = await signUp(app, "owner");
    const res = await request(app)
      .post("/api/properties")
      .set("Authorization", `Bearer ${token}`)
      .send({
        name: "Green Court",
        address: "HSR Layout",
        city: "Bengaluru",
        pincode: "560102",
        type: "building",
        unitCount: 4,
        namingPattern: "alpha",
      });
    expect(res.status).toBe(201);
    const labels = res.body.units.map((u: { label: string }) => u.label);
    expect(labels).toEqual(["A", "B", "C", "D"]);
  });
});

describe("properties: listing and detail", () => {
  it("only returns the calling owner's own properties", async () => {
    const owner1 = await signUp(app, "owner", "Ramesh Reddy");
    const owner2 = await signUp(app, "owner", "Sunita Rao");

    await request(app)
      .post("/api/properties")
      .set("Authorization", `Bearer ${owner1.token}`)
      .send({ name: "Owner1 Property", address: "A", city: "Bengaluru", pincode: "560001", type: "standalone" });

    await request(app)
      .post("/api/properties")
      .set("Authorization", `Bearer ${owner2.token}`)
      .send({ name: "Owner2 Property", address: "B", city: "Bengaluru", pincode: "560002", type: "standalone" });

    const list1 = await request(app).get("/api/properties").set("Authorization", `Bearer ${owner1.token}`);
    expect(list1.body.every((p: { name: string }) => p.name === "Owner1 Property")).toBe(true);

    const list2 = await request(app).get("/api/properties").set("Authorization", `Bearer ${owner2.token}`);
    expect(list2.body.every((p: { name: string }) => p.name === "Owner2 Property")).toBe(true);
  });

  it("returns 404 (not 403) when fetching another owner's property by id", async () => {
    const owner1 = await signUp(app, "owner");
    const owner2 = await signUp(app, "owner");

    const created = await request(app)
      .post("/api/properties")
      .set("Authorization", `Bearer ${owner1.token}`)
      .send({ name: "Private Property", address: "A", city: "Bengaluru", pincode: "560001", type: "standalone" });

    const res = await request(app)
      .get(`/api/properties/${created.body.property.id}`)
      .set("Authorization", `Bearer ${owner2.token}`);

    expect(res.status).toBe(404);
  });

  it("includes unitCount in the list response", async () => {
    const { token } = await signUp(app, "owner");
    await request(app)
      .post("/api/properties")
      .set("Authorization", `Bearer ${token}`)
      .send({
        name: "Sai Nilaya",
        address: "12/4",
        city: "Bengaluru",
        pincode: "560084",
        type: "building",
        unitCount: 8,
      });
    const list = await request(app).get("/api/properties").set("Authorization", `Bearer ${token}`);
    expect(list.body[0].unitCount).toBe(8);
  });
});

describe("units: adding to an existing property", () => {
  it("adds a unit and rejects a duplicate label on the same property", async () => {
    const { token } = await signUp(app, "owner");
    const created = await request(app)
      .post("/api/properties")
      .set("Authorization", `Bearer ${token}`)
      .send({
        name: "Sai Nilaya",
        address: "12/4",
        city: "Bengaluru",
        pincode: "560084",
        type: "building",
        unitCount: 2,
      });
    const propertyId = created.body.property.id;

    const add = await request(app)
      .post(`/api/properties/${propertyId}/units`)
      .set("Authorization", `Bearer ${token}`)
      .send({ label: "109" });
    expect(add.status).toBe(201);

    const dup = await request(app)
      .post(`/api/properties/${propertyId}/units`)
      .set("Authorization", `Bearer ${token}`)
      .send({ label: "109" });
    expect(dup.status).toBe(409);
  });
});
