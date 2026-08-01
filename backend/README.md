# RentKhata — Backend

A working, tested Express + TypeScript API for the rent-collection app specced
out in conversation. Built and verified inside a sandboxed dev environment —
see "Adaptations" below for the handful of places that shaped around this
sandbox's constraints rather than around the product design.

## Status: 8/8 backend features complete, 110/110 tests passing

| # | Feature | Tests | Notes |
|---|---|---|---|
| 1 | Auth | 11 | Mock OTP → JWT. Replay-protected, no duplicate accounts on re-login. |
| 2 | Properties + Units | 10 | Standalone/building fork, bulk unit generation (numeric/alpha). |
| 3 | Tenants | 14 | Invite-accept flow, offline tenants + opening balance, roommates. |
| 4 | Billing | 13 | ÷-occupied-units split (no rupee lost/invented), edit audit trail. |
| 5 | Payments | 19 | Manual / mock-Razorpay / screenshot paths, review queue, ledger effects. |
| 6 | Dashboard | 13 | Collected/outstanding/overdue aggregation, per-property grouping. |
| 7 | Move-out + settlement | 15 | Itemized deductions, refund calculation, archive. |
| 8 | AI assistant | 15 | TanStack AI, owner-scoped tools reading the real DB. |

Run everything yourself:

```bash
cd backend
npm install
npm test          # 110 tests, ~15s
npm run typecheck # tsc --noEmit
npm run build      # production build to dist/
npm run dev         # starts on :4000
```

## Adaptations made for this sandbox (and how to undo each one)

This environment's outbound network is restricted to package registries
(npm, GitHub) — it cannot reach Prisma's engine CDN, Firebase, Razorpay,
Twilio, or AWS. Four things were built as sandbox-appropriate stand-ins,
each behind the same interface a real integration would use:

1. **Database: `node:sqlite` instead of Prisma + Postgres.**
   Prisma's `prisma generate` needs to download a native query engine from
   `binaries.prisma.sh`, which this sandbox can't reach. Node 22 ships a
   built-in SQLite module, so the whole data layer is hand-written SQL
   (`src/db/schema.sql`) behind small typed repository functions
   (`src/db/repos/*.ts`) — no ORM, no engine binary, nothing to download.
   **To move to Postgres:** rewrite `src/db/client.ts` to open a `pg` pool
   instead of `DatabaseSync`, and translate `schema.sql`'s SQLite syntax to
   Postgres (mostly changing `TEXT` timestamps to `TIMESTAMPTZ` and
   `datetime('now')` to `now()`). The repo functions' call sites don't change.

2. **OTP: in-memory + returned in the response, instead of Firebase/SMS.**
   `src/services/otp.ts` generates and checks a 6-digit code with the same
   `requestOtp`/`verifyOtp` contract a real integration would have — it just
   returns the code in the API response (`devCode`) since there's no SMS
   channel here to receive it on. **To go live:** swap the body of
   `requestOtp` for a Firebase Admin SDK call, and delete the `devCode` field
   from the response.

3. **Payments: manual/mock-Razorpay/screenshot, no live gateway.**
   `POST /tenants/:id/payments/razorpay/mock` immediately marks a payment
   approved instead of opening a real checkout and verifying a webhook
   signature. **To go live:** replace that one handler with the real
   Razorpay order-create + webhook-verify flow; the `Payment` row shape,
   the ledger, and the review-queue logic don't change.

4. **AI: real TanStack AI wiring, no API key set.**
   `POST /api/ai/chat` is fully wired — `@tanstack/ai` + `@tanstack/ai-anthropic`,
   owner-scoped tools, the documented Express SSE streaming pattern — but
   without a live key it correctly returns `500 "ANTHROPIC_API_KEY not
   configured"` rather than crashing (this exact path is tested). **To go
   live:** set `ANTHROPIC_API_KEY` in `.env`. Nothing else changes.

Everything else — the ÷-occupied-units billing split, the bill edit-audit
trail, the offline-tenant/opening-balance model, the ledger, the move-out
settlement math, ownership/role access control — is real production logic,
not a stand-in, and is what the 110 tests actually exercise.

## What the AI assistant actually does

`POST /api/ai/chat` is an "ask your khata" assistant scoped to the calling
owner. It has four tools (`src/services/aiTools.ts`), each a plain,
independently-tested function wrapped in `toolDefinition().server(...)`:

- `getPortfolioSummary` — this month's expected/collected/outstanding
- `listOverdueTenants` — who owes what, right now
- `getTenantBalance` — look up one named tenant's balance
- `draftReminderMessage` — draft a WhatsApp-style reminder from their real balance

The tools are constructed fresh per request as `buildOwnerTools(req.user.id)`,
so the model can only ever see the calling owner's own data — there's a
dedicated test (`ai.test.ts`, "critical: tools are scoped per-owner") proving
a second owner's tools can't find the first owner's tenants no matter what
name is searched.

## API surface

All routes are under `/api`. Auth via `Authorization: Bearer <token>`.

```
POST   /auth/otp/request              { phone }
POST   /auth/otp/verify               { phone, code, name?, role? }
GET    /auth/me

POST   /properties                    (owner)
GET    /properties
GET    /properties/:id
POST   /properties/:id/units

POST   /units/:unitId/invites         (owner)
GET    /invites/:token                (public)
POST   /invites/:token/accept         (tenant)
POST   /invites/:token/revoke         (owner)
GET    /invites                       (owner, pending only)
POST   /units/:unitId/tenants/offline (owner)
POST   /tenants/:id/convert-to-invite (owner)
GET    /properties/:id/tenants        (owner)
GET    /tenants/:id                   (owner or the tenant)

POST   /properties/:id/monthly-charges/preview  (owner)
POST   /properties/:id/monthly-charges          (owner)
GET    /properties/:id/monthly-charges/:month   (owner)
GET    /bills/:id                     (owner or the tenant)
GET    /tenants/:id/bills             (owner or the tenant)

POST   /tenants/:id/payments/manual            (owner)
POST   /tenants/:id/payments/razorpay/mock     (tenant)
POST   /tenants/:id/payments/screenshot        (tenant)
GET    /tenants/:id/payments          (owner or the tenant)
GET    /reviews                       (owner, pending screenshots)
POST   /payments/:id/approve          (owner)
POST   /payments/:id/reject           (owner)

GET    /dashboard?month=YYYY-MM       (owner)

POST   /tenants/:id/moveout/request         (tenant)
POST   /tenants/:id/moveout/settle          (owner)
GET    /tenants/:id/moveout/settlement      (owner or the tenant)
GET    /tenants/archived                    (owner)

POST   /ai/chat                       (owner, SSE stream)
GET    /ai/status                     (owner)
```

## Two real bugs the test suite caught (left in as a note, not a boast)

- `node:sqlite`'s named-parameter binding is stricter than some other SQLite
  drivers: it throws if the params object has keys the SQL string doesn't
  reference. Two `UPDATE` statements (bill edits, monthly-charge edits) only
  broke on a *second* call to the same endpoint — which is exactly why a
  "generate once" test didn't catch it but a "generate twice, check the edit"
  test did.
- Express 5's route-param type inference doesn't always propagate through
  chained middleware, surfacing as `req.params.x: string | string[]`.

## Not built yet

- **Frontend.** Nothing yet — this response was backend-only.
- **PDF receipts.** The `Payment` record is real; rendering it as a
  downloadable PDF is not implemented.
- **WhatsApp/SMS delivery.** Reminders are draftable (via the AI tool or a
  template) but nothing actually sends yet — no Twilio integration.
- **File storage for screenshots.** `proofUrl` is stored as a string; there's
  no actual upload endpoint or S3/local-disk handling behind it yet.
