# RentKhata

A multi-tenant rent-collection app for Indian property owners.

```
backend/    Express + node:sqlite + TanStack AI   — 111/111 tests passing
mobile/     Expo + React Native + Expo Router     — iOS · Android · Web  ← use this
frontend/   React DOM + Vite                      — web only (superseded)
```

`mobile/` is the real client: one codebase targeting iOS, Android and Web.
`frontend/` was an earlier browser-only build — kept only for reference, since
its screens map 1:1 to the Expo ones.

## Run

```bash
cd backend && npm install && npm run dev     # API on :4000
cd mobile  && npm install && npx expo start  # then press i / a / w
```

On a physical device, point the app at your machine:
`EXPO_PUBLIC_API_URL=http://<your-lan-ip>:4000 npx expo start`

Sign in with any valid Indian mobile number — the OTP appears on screen,
since there's no SMS gateway in a dev environment.

## Real vs. mocked

Real, tested logic: the ÷-occupied-units billing split, bill edit-audit
trails, the offline-tenant + opening-balance model, the running-balance
ledger, move-out settlement maths, and all ownership/role access control.

Mocked because this build environment can't reach them — each behind the
interface the real service would use, so going live touches one file apiece:

| Mocked | Swap in | Where |
|---|---|---|
| OTP over SMS | Firebase Admin SDK | `backend/src/services/otp.ts` |
| Razorpay checkout | Real order + webhook verify | `backend/src/routes/payments.ts` |
| Postgres | `pg` pool + translated DDL | `backend/src/db/client.ts` |
| AI assistant | Set `ANTHROPIC_API_KEY` | `backend/.env` |

## Verification status

Backend is thoroughly tested (111 automated tests). The mobile app
type-checks and bundles cleanly through Metro, and was verified serving and
calling the live API — but **iOS and Android builds were never run**, because
this environment has no Xcode or Android SDK. Run `npx expo start` locally
before trusting it on device. `mobile/README.md` has the full breakdown.
