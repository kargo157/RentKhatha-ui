import { z } from "zod";
import { toolDefinition } from "@tanstack/ai";
import { db } from "../db/client.js";
import { getDashboard } from "./dashboard.js";
import { computeLedger } from "./ledger.js";

function currentMonth(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

// ---------------------------------------------------------------------
// Raw logic — plain functions, independently unit-testable without a
// model in the loop. The toolDefinition wrappers below are thin adapters
// around these.
// ---------------------------------------------------------------------

export function portfolioSummaryFor(ownerId: string) {
  const d = getDashboard(ownerId, currentMonth());
  return {
    month: d.month,
    expected: d.expected,
    collected: d.collected,
    outstanding: d.outstanding,
    overdueCount: d.overdue.length,
    awaitingCount: d.awaiting.length,
    pendingReviewCount: d.pendingReviewCount,
    propertyCount: d.properties.length,
  };
}

export function overdueTenantsFor(ownerId: string) {
  const d = getDashboard(ownerId, currentMonth());
  return d.overdue.map((t) => ({
    name: t.name,
    property: t.propertyName,
    unit: t.unitLabel,
    balance: t.rentBalance,
    hasApp: !t.isOffline,
  }));
}

interface TenantMatch {
  tenancyId: string;
  name: string;
  phone: string;
  isOffline: boolean;
  propertyName: string;
  unitLabel: string;
  rentBalance: number;
  depositCollected: number;
  depositTarget: number;
}

// Owners refer to tenants by name in conversation, not by opaque id, so
// this does a scoped, case-insensitive substring match — restricted to
// units belonging to properties this owner actually owns.
function searchTenantsByName(ownerId: string, name: string): TenantMatch[] {
  const rows = db
    .prepare(
      `SELECT t.id as tenancy_id, t.name, t.phone, t.is_offline,
              p.name as property_name, u.label as unit_label
       FROM tenancies t
       JOIN units u ON u.id = t.unit_id
       JOIN properties p ON p.id = u.property_id
       WHERE p.owner_id = ? AND t.status != 'archived' AND t.is_primary_payer = 1
         AND lower(t.name) LIKE lower(?)`
    )
    .all(ownerId, `%${name}%`) as unknown as Array<{
    tenancy_id: string;
    name: string;
    phone: string;
    is_offline: 0 | 1;
    property_name: string;
    unit_label: string;
  }>;

  return rows.map((r) => {
    const ledger = computeLedger(r.tenancy_id);
    return {
      tenancyId: r.tenancy_id,
      name: r.name,
      phone: r.phone,
      isOffline: r.is_offline === 1,
      propertyName: r.property_name,
      unitLabel: r.unit_label,
      rentBalance: ledger.rentBalance,
      depositCollected: ledger.depositCollected,
      depositTarget: ledger.depositTarget,
    };
  });
}

export type TenantLookupResult =
  | { status: "found"; tenant: TenantMatch }
  | { status: "not_found" }
  | { status: "ambiguous"; matches: TenantMatch[] };

export function getTenantBalanceFor(ownerId: string, tenantName: string): TenantLookupResult {
  const matches = searchTenantsByName(ownerId, tenantName);
  if (matches.length === 0) return { status: "not_found" };
  if (matches.length > 1) return { status: "ambiguous", matches };
  return { status: "found", tenant: matches[0]! };
}

export type DraftReminderResult = { status: "found"; message: string } | { status: "not_found" } | { status: "ambiguous"; matches: TenantMatch[] };

export function draftReminderFor(ownerId: string, tenantName: string): DraftReminderResult {
  const result = getTenantBalanceFor(ownerId, tenantName);
  if (result.status !== "found") return result;

  const t = result.tenant;
  const message =
    t.rentBalance > 0
      ? `Hi ${t.name}, this is a reminder that ₹${t.rentBalance} is pending for ${t.unitLabel}. Please pay at your earliest convenience. Thank you!`
      : `Hi ${t.name}, just confirming your rent for ${t.unitLabel} is fully up to date. Thank you!`;

  return { status: "found", message };
}

// ---------------------------------------------------------------------
// Tool definitions — isomorphic per TanStack AI's model, instantiated as
// server tools closing over the authenticated owner's id so the model can
// never reach another owner's data, regardless of what it's asked.
// ---------------------------------------------------------------------

export function buildOwnerTools(ownerId: string) {
  const portfolioSummary = toolDefinition({
    name: "getPortfolioSummary",
    description:
      "Get this month's rent collection summary across all of the owner's properties: expected, collected, outstanding, and counts of overdue/awaiting/pending-review tenants.",
    inputSchema: z.object({}),
    outputSchema: z.object({
      month: z.string(),
      expected: z.number(),
      collected: z.number(),
      outstanding: z.number(),
      overdueCount: z.number(),
      awaitingCount: z.number(),
      pendingReviewCount: z.number(),
      propertyCount: z.number(),
    }),
  }).server(async () => portfolioSummaryFor(ownerId));

  const listOverdue = toolDefinition({
    name: "listOverdueTenants",
    description: "List every tenant who is currently overdue on rent, with their property, unit, and balance owed.",
    inputSchema: z.object({}),
    outputSchema: z.array(
      z.object({
        name: z.string(),
        property: z.string(),
        unit: z.string(),
        balance: z.number(),
        hasApp: z.boolean(),
      })
    ),
  }).server(async () => overdueTenantsFor(ownerId));

  const getTenantBalance = toolDefinition({
    name: "getTenantBalance",
    description:
      "Look up a specific tenant by name and return their current rent balance and deposit status. Use this when the owner asks about one named tenant.",
    inputSchema: z.object({ tenantName: z.string().describe("The tenant's name, or part of it") }),
    outputSchema: z.any(),
  }).server(async ({ tenantName }) => getTenantBalanceFor(ownerId, tenantName));

  const draftReminder = toolDefinition({
    name: "draftReminderMessage",
    description:
      "Draft a short WhatsApp-style rent reminder message for a named tenant, based on their real current balance. Returns the message text for the owner to review and send.",
    inputSchema: z.object({ tenantName: z.string() }),
    outputSchema: z.any(),
  }).server(async ({ tenantName }) => draftReminderFor(ownerId, tenantName));

  return [portfolioSummary, listOverdue, getTenantBalance, draftReminder];
}
