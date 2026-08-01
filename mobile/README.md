# RentKhata — Mobile (Expo / React Native)

One codebase for **iOS, Android and Web**, built with Expo SDK 57, Expo Router
and TanStack Query, talking to the tested API in `../backend`.

This replaces the earlier `../frontend` build, which was React DOM (browser
only) and could never have produced an app-store binary. That was a mistake on
my part — this is the corrected version.

## Run it

```bash
# terminal 1 — API
cd backend && npm install && npm run dev

# terminal 2 — app
cd mobile && npm install && npx expo start
```

Then press `i` for iOS simulator, `a` for Android, or `w` for web. Scanning
the QR code with Expo Go runs it on a real phone.

**Pointing the app at your API.** On a simulator, `localhost` works. On a
physical device, `localhost` means the phone itself — set your machine's LAN
address first:

```bash
EXPO_PUBLIC_API_URL=http://192.168.1.5:4000 npx expo start
```

**Signing in:** any valid Indian mobile number (10 digits, starting 6–9).
There's no SMS gateway in a dev environment, so the OTP is shown on screen.

## What I verified, and what I couldn't

Being precise about this, because "it builds" and "it runs on a phone" are
different claims:

| Check | Status |
|---|---|
| `tsc --noEmit` across every screen | ✅ clean |
| `expo export --platform web` (Metro bundler, 863 modules) | ✅ succeeds |
| Exported bundle serves and contains the real screens | ✅ verified |
| Backend API reachable and returning correct data | ✅ verified |
| **iOS simulator / device** | ❌ **not tested — no Xcode in this environment** |
| **Android emulator / device** | ❌ **not tested — no Android SDK** |

Metro is the same bundler that produces native builds, so a clean web export
is meaningful signal — but it is not proof the app runs on a phone. Please run
`npx expo start` locally and press `i`/`a` before trusting it on device.

Native-specific things that genuinely can't be verified without a device:
SecureStore behaviour on real Keychain / EncryptedSharedPreferences, keyboard
avoidance, safe-area insets on notched screens, and SSE streaming through
React Native's fetch (the AI screen has a non-streaming fallback for exactly
this reason).

## Structure

```
app/                          Expo Router — file path IS the route
├── _layout.tsx               root: query client, safe area, auth redirect
├── index.tsx                 entry redirect
├── (auth)/login.tsx          phone → OTP → role → profile
├── (owner)/
│   ├── _layout.tsx           tab bar, with live review-queue badge
│   ├── index.tsx             dashboard  ← the primary screen
│   ├── properties.tsx
│   ├── reviews.tsx           approve / reject payment proofs
│   ├── ask.tsx               TanStack AI assistant
│   └── settings.tsx
├── property/[id].tsx         unit grid with live balances
├── tenant/[id].tsx           ledger + record payment
└── tenant.tsx                tenant home

src/
├── theme/index.ts            design tokens as StyleSheet
├── lib/api.ts                typed client, SecureStore token storage
├── lib/auth.ts               useMe / signIn / signOut
└── components/ui.tsx         Icon, Btn, Chip, Field, Banner, Empty…
```

## Design system

Same token values as the HTML mockups and the web build, ported to
`StyleSheet`. The one hard rule carries through unchanged: **lac red
(`#B3202E`) only ever means money owed** — never a brand accent, never a
destructive-action colour. Rupee figures use a monospace face so they align
down a column like ledger entries, and Indian digit grouping (₹1,00,000).

## Still to build

- Tenant home is a placeholder. The backend has no "list my tenancies"
  endpoint, so the screen says so plainly rather than guessing.
- Add-property, invite-tenant, monthly-charges entry, move-out settlement and
  receipts all have working, tested backend endpoints but no screens yet.
- No component tests. Verified via typecheck, Metro export, and a live
  end-to-end run against the API.
