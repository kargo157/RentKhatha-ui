# RentKhata — Complete Frontend Screen Inventory

**Stack:** Expo Router + TanStack Query + React Native (iOS / Android / Web)
**Roles:** Owner, Tenant
**Total screens:** 34 (13 shared/auth, 21 role-specific)

---

# A. AUTH & ONBOARDING (Shared)

## A1. Splash / Auth Gate
**Route:** `app/index.tsx`

| Aspect | Detail |
|---|---|
| **Purpose** | Decide where to send the user on app open |
| **Data** | Cached Firebase session, user role from `/auth/me` |
| **Logic** | No session → Login. Session + role=owner → Owner Dashboard. Session + role=tenant → Tenant Home. Session but no tenancy → Waiting screen |
| **User actions** | None (automatic redirect) |
| **States** | Loading spinner, session-expired redirect |

---

## A2. Login — Phone Entry
**Route:** `app/(auth)/login.tsx`

| Aspect | Detail |
|---|---|
| **Purpose** | Capture phone number, trigger Firebase OTP |
| **Fields** | Country code (+91 fixed), 10-digit mobile |
| **User actions** | Enter phone → Send OTP |
| **Validation** | Indian mobile regex, 10 digits, starts 6–9 |
| **States** | Idle, sending, rate-limited ("Too many attempts, try in X min"), network error |
| **Notes** | Single entry point for both owner and tenant — role resolved after OTP |

---

## A3. OTP Verification
**Route:** `app/(auth)/verify.tsx`

| Aspect | Detail |
|---|---|
| **Purpose** | Verify 6-digit OTP, create Firebase session |
| **User actions** | Enter OTP, Resend OTP, Change number (back) |
| **Features** | Auto-read SMS on Android, 30s resend countdown, auto-submit on 6th digit |
| **States** | Verifying, wrong OTP, expired OTP, resend cooldown |
| **On success** | New user → A4 Role Selection. Existing → dashboard by role |

---

## A4. Role Selection (New Users Only)
**Route:** `app/(auth)/role.tsx`

| Aspect | Detail |
|---|---|
| **Purpose** | First-time users declare whether they are an owner |
| **User actions** | Tap "I own properties" → A5 Owner Profile. Tap "I'm a tenant" → A6 Invite Required |
| **Notes** | Tenants arriving via invite deep link **skip this screen** — role is pre-set by the invite token |

---

## A5. Owner Profile Setup
**Route:** `app/(auth)/owner-setup.tsx`

| Aspect | Detail |
|---|---|
| **Fields** | Full name, email (optional), business/portfolio name (optional) |
| **User actions** | Save & continue → Owner Dashboard (empty state) |
| **Validation** | Name required, email format if provided |

---

## A6. Invite Required (Tenant, No Invite)
**Route:** `app/(auth)/no-invite.tsx`

| Aspect | Detail |
|---|---|
| **Purpose** | Dead-end for tenants who signed up without an invite link |
| **Content** | "Ask your owner to send you an invite link" |
| **User actions** | Paste invite code manually, Logout, Contact support |

---

## A7. Accept Invite (Deep Link Landing)
**Route:** `app/invite/[token].tsx` — handles `rentkhata://invite/:token` and `https://…/invite/:token`

| Aspect | Detail |
|---|---|
| **Purpose** | Tenant lands here from owner's shared link |
| **Data shown** | Property name, unit number, monthly rent, deposit amount, owner name |
| **User actions** | Accept & Sign Up (→ A2 login flow, token preserved), Decline |
| **States** | Valid, expired token, already-used token, revoked token |
| **Post-accept** | Tenancy created, tenant linked to unit, owner notified |

---

# B. OWNER SCREENS

## B1. Owner Dashboard ⭐ (Primary Screen)
**Route:** `app/(owner)/index.tsx`

| Aspect | Detail |
|---|---|
| **Purpose** | Answer "who hasn't paid?" at a glance — the #1 pain point |
| **Hero metrics** | Collected this month (₹), Pending this month (₹), Overdue count |
| **Sections** | 1. Month selector (default: current)<br>2. Collection progress bar (collected / expected)<br>3. **Pending Review** badge — count of screenshots awaiting approval<br>4. **Overdue tenants** list (past the 5th, unpaid) — name, unit, amount, days overdue<br>5. **Awaiting payment** list (not yet overdue)<br>6. Property-wise summary cards |
| **User actions** | Tap overdue tenant → B9 Tenant Detail<br>Tap "Send reminder" (inline, per tenant)<br>Tap "Remind all overdue" (bulk)<br>Tap Pending Review → B13 Review Queue<br>Switch month<br>Pull to refresh |
| **Data** | `GET /dashboard?month=YYYY-MM` |
| **States** | Empty (no properties → CTA "Add your first property"), loading skeleton, error retry |

---

## B2. Properties List
**Route:** `app/(owner)/properties/index.tsx`

| Aspect | Detail |
|---|---|
| **Content** | Card per property: name, address, unit count, occupied/vacant split, this month's collected/pending |
| **User actions** | Tap property → B4 Property Detail<br>+ Add Property → B3<br>Search/filter by name<br>Swipe/long-press → Edit, Archive |
| **States** | Empty state with illustration + "Add Property" CTA |

---

## B3. Add / Edit Property
**Route:** `app/(owner)/properties/new.tsx` and `app/(owner)/properties/[id]/edit.tsx`

| Aspect | Detail |
|---|---|
| **Fields** | Property name, full address, city, pincode, **type: Standalone House / Multi-unit Building** |
| **Conditional** | If Multi-unit → number of units + bulk unit-name generator (101, 102, 103…)<br>If Standalone → single implicit unit created automatically |
| **User actions** | Save, Cancel, Delete (edit mode only, blocked if active tenancies exist) |
| **Validation** | Name required, pincode 6 digits, unit count ≥ 1 |

---

## B4. Property Detail
**Route:** `app/(owner)/properties/[id]/index.tsx`

| Aspect | Detail |
|---|---|
| **Header** | Property name, address, occupancy (e.g. "8 of 10 occupied") |
| **Tabs** | **Units** \| **Charges** \| **History** |
| **Units tab** | List of units — number, tenant name or "Vacant", rent, this month's payment status chip (Paid / Partial / Pending / Overdue) |
| **Charges tab** | Shortcut to B6 Monthly Charges Entry for this building |
| **History tab** | Month-by-month collection summary for the property |
| **User actions** | Tap unit → B5 Unit Detail<br>+ Add Unit<br>Edit property<br>Enter monthly charges → B6 |

---

## B5. Unit Detail
**Route:** `app/(owner)/units/[id].tsx`

| Aspect | Detail |
|---|---|
| **Content** | Unit number, rent amount, current tenant(s) with primary-payer badge, deposit status, occupancy dates |
| **User actions** | If vacant → **Invite Tenant** → B7<br>If occupied → View tenant → B9, Edit rent, Initiate move-out → B15<br>View unit payment history |
| **Notes** | Roommates shown as a list; primary payer clearly marked (only they receive bills/reminders) |

---

## B6. Monthly Charges Entry ⭐ (Building-Level)
**Route:** `app/(owner)/properties/[id]/charges.tsx`

| Aspect | Detail |
|---|---|
| **Purpose** | Enter shared water + cleaning charges once per building per month |
| **Fields** | Month selector, **Water bill total (₹)**, **Cleaning charges total (₹)**, optional custom charge rows (label + amount) |
| **Live preview** | "Occupied units this month: **8**" → per-unit share auto-calculated: `(water + cleaning + custom) ÷ 8` |
| **Occupancy rule** | Any unit occupied *at any point* during the month counts — including mid-month move-outs |
| **User actions** | Enter amounts → see live split → **Generate Bills** (creates bill per occupied unit = rent + share)<br>Edit previously generated charges → triggers recalculation + tenant notification<br>View occupied-unit breakdown |
| **States** | Not yet entered, generated, edited-after-generation (shows "Edited" badge) |
| **Guardrails** | Warning modal if editing after tenants have already paid: "3 tenants have paid against this bill. They will be notified of the change." |

---

## B7. Invite Tenant
**Route:** `app/(owner)/units/[id]/invite.tsx`

| Aspect | Detail |
|---|---|
| **Fields** | Tenant name, phone, **monthly rent**, **security deposit target**, move-in date, roommate toggle |
| **User actions** | Generate invite link → Share sheet (WhatsApp / SMS / Copy link)<br>Set link expiry (default 7 days)<br>Add roommate (secondary tenant, no billing) |
| **Output** | Deep link `rentkhata://invite/:token` + web fallback URL |
| **Notes** | Deposit target set here drives the installment tracker in B11 |

---

## B8. Pending Invites
**Route:** `app/(owner)/invites.tsx`

| Aspect | Detail |
|---|---|
| **Content** | Sent invites — tenant name, unit, sent date, expiry countdown, status (Pending / Accepted / Expired) |
| **User actions** | Resend link, Copy link, Revoke invite, Extend expiry |

---

## B9. Tenant Detail / Ledger ⭐
**Route:** `app/(owner)/tenants/[id].tsx`

| Aspect | Detail |
|---|---|
| **Header** | Name, phone (tap to call/WhatsApp), unit, property, move-in date |
| **Balance card** | **Total outstanding balance** (single running figure across all months) |
| **Pending months** | List of months with unpaid balance — e.g. "Jun 2026 — ₹3,200 pending", "Jul 2026 — ₹11,500 pending" |
| **Deposit card** | ₹35,000 of ₹50,000 collected — installment list, progress bar |
| **Payment ledger** | Chronological: date, amount, method (Razorpay / Screenshot / Manual), status |
| **User actions** | **Record Manual Payment** → B12<br>**Send Reminder** (push + WhatsApp/SMS)<br>Edit rent amount<br>View/download receipts<br>**Initiate Move-out** → B15<br>Call / WhatsApp tenant |
| **Key model** | Single ledger — payments reduce the overall balance, no rent-vs-water allocation |

---

## B10. Bills List
**Route:** `app/(owner)/bills/index.tsx`

| Aspect | Detail |
|---|---|
| **Content** | All bills for a selected month across properties — tenant, unit, rent + charges breakdown, total, paid/pending |
| **Filters** | Month, property, status (Paid / Partial / Pending / Overdue) |
| **User actions** | Tap bill → B11 Bill Detail, Bulk send reminders, Export view (screen only, no file export in v1) |

---

## B11. Bill Detail
**Route:** `app/(owner)/bills/[id].tsx`

| Aspect | Detail |
|---|---|
| **Breakdown** | Rent ₹10,000 + Water share ₹450 + Cleaning share ₹200 = **₹10,650** |
| **Payment status** | Paid ₹5,000 / Balance ₹5,650 |
| **Edit history** | Audit trail — who edited, when, old → new values |
| **User actions** | **Edit bill** (adjust amounts → tenant auto-notified), Send reminder, Record payment, View receipt |

---

## B12. Record Manual Payment
**Route:** `app/(owner)/payments/record.tsx`

| Aspect | Detail |
|---|---|
| **Purpose** | Log cash / bank transfer / UPI received outside the app |
| **Fields** | Tenant (pre-filled or picker), amount, date received, method (Cash / Bank / UPI / Cheque), **payment type: Rent / Deposit**, note, optional photo attachment |
| **User actions** | Save → balance updates instantly, receipt auto-generated, tenant notified |
| **Validation** | Amount > 0, warning if amount exceeds outstanding balance ("This creates a credit of ₹X") |

---

## B13. Payment Review Queue ⭐
**Route:** `app/(owner)/reviews/index.tsx`

| Aspect | Detail |
|---|---|
| **Purpose** | Approve/reject tenant-uploaded payment screenshots |
| **Content** | Queue of `pending_review` submissions — tenant, unit, claimed amount, type (Rent/Deposit), submitted date, screenshot thumbnail |
| **Badge** | Count surfaces on Dashboard and tab bar |
| **User actions** | Tap → B14 Review Detail, Quick-approve from list, Sort by oldest/newest |
| **States** | Empty ("No submissions to review"), loading |

---

## B14. Review Submission Detail
**Route:** `app/(owner)/reviews/[id].tsx`

| Aspect | Detail |
|---|---|
| **Content** | Full-screen screenshot (pinch-zoom), claimed amount, tenant note, tenant's outstanding balance for context |
| **User actions** | **Approve** → status `paid`, balance reduced, receipt generated, tenant notified<br>**Approve with different amount** (if screenshot shows a different figure)<br>**Reject** → mandatory reason note, tenant notified to re-upload<br>Zoom / rotate / download image |
| **Applies to** | Both rent and deposit submissions |

---

## B15. Move-Out & Deposit Settlement ⭐
**Route:** `app/(owner)/tenants/[id]/moveout.tsx`

| Aspect | Detail |
|---|---|
| **Purpose** | End tenancy and settle the security deposit |
| **Step 1** | Move-out date picker |
| **Step 2 — Deductions** | Itemized rows: label + amount. Pre-filled suggestion: outstanding rent balance. Add rows for damages, cleaning, utilities |
| **Step 3 — Calculation** | Auto-computed:<br>`Deposit held ₹50,000`<br>`− Unpaid rent ₹8,000`<br>`− Damages ₹3,500`<br>`− Cleaning ₹1,500`<br>`= Refundable ₹37,000` |
| **Step 4** | Record refund (amount, date, method) or mark as pending |
| **User actions** | Add/remove deduction rows, Confirm settlement, Generate settlement statement PDF |
| **On confirm** | Unit → vacant, tenancy → archived, tenant retains read-only history access |

---

## B16. Past Tenants (Archive)
**Route:** `app/(owner)/tenants/archive.tsx`

| Aspect | Detail |
|---|---|
| **Content** | Former tenants — name, unit, tenure dates, total collected, deposit settlement summary |
| **User actions** | Search, tap → read-only ledger + settlement statement |
| **Rule** | Data is never deleted, only archived |

---

## B17. Reminders
**Route:** `app/(owner)/reminders.tsx`

| Aspect | Detail |
|---|---|
| **Auto settings** | Toggle auto-reminders, days-before-due offset (default: 2 days before the 5th), overdue follow-up cadence |
| **Channels** | Push / WhatsApp / SMS — independently toggleable |
| **Manual send** | Select tenants (multi-select) → compose/choose template → send now |
| **History** | Log of reminders sent — tenant, channel, timestamp, delivery status |
| **User actions** | Configure schedule, Edit message templates, Bulk send, View delivery log |

---

## B18. Notifications (Owner)
**Route:** `app/(owner)/notifications.tsx`

| Aspect | Detail |
|---|---|
| **Content** | Payment received, screenshot submitted for review, invite accepted, tenant move-out request |
| **User actions** | Tap → deep-link to relevant screen, Mark read, Mark all read, Clear |

---

## B19. Owner Settings
**Route:** `app/(owner)/settings.tsx`

| Aspect | Detail |
|---|---|
| **Sections** | Profile (name, email, phone)<br>**Razorpay account** — link account, payout settings<br>Notification preferences<br>Default due date (5th)<br>App language<br>Logout / Delete account |

---

# C. TENANT SCREENS

## C1. Tenant Home ⭐ (Primary Screen)
**Route:** `app/(tenant)/index.tsx`

| Aspect | Detail |
|---|---|
| **Hero card** | **Amount due** (₹), due date (5th), status chip: Paid / Partial / Pending / **Overdue** |
| **Breakdown** | Rent ₹10,000 + Water ₹450 + Cleaning ₹200 = ₹10,650 |
| **Balance** | Total outstanding across all months, with pending-months list |
| **Deposit strip** | ₹35,000 of ₹50,000 paid — progress bar |
| **User actions** | **Pay Now** → C3<br>**Upload Payment Proof** → C5<br>View bill detail → C2<br>View history → C6<br>Pull to refresh |
| **States** | All settled ("You're all caught up ✓"), submission pending review, submission rejected (red banner with reason) |

---

## C2. Bill Detail (Tenant)
**Route:** `app/(tenant)/bills/[id].tsx`

| Aspect | Detail |
|---|---|
| **Content** | Full line-item breakdown, due date, amount paid so far, balance |
| **Shared charge note** | "Water & cleaning split across 8 occupied units" — transparency on the divisor |
| **Edit banner** | If the owner edited the bill: "Updated on 12 Jul — ₹11,200 → ₹10,650" |
| **User actions** | Pay Now, Upload proof, Download receipt (if paid), Contact owner |

---

## C3. Pay Now (Razorpay Checkout)
**Route:** `app/(tenant)/pay/[billId].tsx`

| Aspect | Detail |
|---|---|
| **Fields** | Amount (pre-filled with balance, **editable for partial payment**), payment type (Rent / Deposit) |
| **Flow** | Confirm amount → Razorpay checkout sheet (UPI / card / netbanking) → C4 result |
| **Validation** | Amount > 0, ≤ outstanding balance |
| **Notes** | Partial payments explicitly allowed — the running balance model supports it |

---

## C4. Payment Result
**Route:** `app/(tenant)/pay/result.tsx`

| Aspect | Detail |
|---|---|
| **Success** | Confirmation, amount, updated balance, **Download receipt**, Share receipt |
| **Failure** | Reason, Retry, Try another method, Contact support |
| **Pending** | "Payment is being confirmed" — polls webhook status |

---

## C5. Upload Payment Proof ⭐
**Route:** `app/(tenant)/upload-proof.tsx`

| Aspect | Detail |
|---|---|
| **Purpose** | Submit a screenshot for payments made outside the app (UPI, cash, bank transfer) |
| **Fields** | **Screenshot** (camera or gallery), amount paid, payment date, method, **type: Rent / Deposit**, optional note to owner |
| **User actions** | Pick/capture image, crop, submit |
| **On submit** | Status `pending_review`, owner notified, tenant sees "Awaiting owner approval" |
| **Validation** | Image required, max 5MB, amount > 0 |

---

## C6. Submission Status
**Route:** `app/(tenant)/submissions.tsx`

| Aspect | Detail |
|---|---|
| **Content** | All uploaded proofs — thumbnail, amount, date, status (Pending / Approved / **Rejected**) |
| **Rejected state** | Shows owner's rejection reason + **Re-upload** button |
| **User actions** | Tap → full view, Re-upload rejected, Cancel pending submission |

---

## C7. Payment History (Tenant)
**Route:** `app/(tenant)/history.tsx`

| Aspect | Detail |
|---|---|
| **Content** | Month-wise ledger — bill amount, paid, balance, method, date |
| **Filters** | Year, payment type (Rent / Deposit) |
| **User actions** | Tap month → bill detail, Download receipt per payment |

---

## C8. Deposit Status
**Route:** `app/(tenant)/deposit.tsx`

| Aspect | Detail |
|---|---|
| **Content** | Target ₹50,000, paid ₹35,000, remaining ₹15,000 — installment list with dates and methods |
| **User actions** | **Pay deposit installment** → C3 (type=Deposit), Upload deposit proof → C5 |
| **On move-out** | Displays settlement statement — deductions itemized, refundable amount, refund status |

---

## C9. Receipts
**Route:** `app/(tenant)/receipts.tsx`

| Aspect | Detail |
|---|---|
| **Content** | All auto-generated PDF receipts, newest first |
| **User actions** | View PDF in-app, Download, Share (WhatsApp / email) |

---

## C10. Notifications (Tenant)
**Route:** `app/(tenant)/notifications.tsx`

| Aspect | Detail |
|---|---|
| **Content** | Rent due reminder, overdue alert, proof approved/rejected, **bill edited by owner**, deposit received, move-out settlement ready |
| **User actions** | Tap → deep-link, Mark read, Clear |

---

## C11. Tenant Settings
**Route:** `app/(tenant)/settings.tsx`

| Aspect | Detail |
|---|---|
| **Sections** | Profile, unit & owner details (read-only), notification preferences (push/SMS/WhatsApp), language, logout |

---

# D. SHARED / UTILITY SCREENS

## D1. Receipt Viewer
**Route:** `app/receipt/[id].tsx` — PDF render, download, share. Accessed by both roles.

## D2. Image Viewer
**Route:** `app/image/[url].tsx` — full-screen screenshot with pinch-zoom, rotate, download.

## D3. Error / Offline
**Route:** `app/+not-found.tsx` + global error boundary — network offline banner, retry, 404 fallback.

---

# E. NAVIGATION STRUCTURE

## Owner Tab Bar
```
🏠 Dashboard  |  🏢 Properties  |  ✅ Reviews (badge)  |  🔔 Alerts  |  ⚙️ Settings
```

## Tenant Tab Bar
```
🏠 Home  |  📜 History  |  🧾 Receipts  |  🔔 Alerts  |  ⚙️ Settings
```

## Deep Links
| Link | Destination |
|---|---|
| `rentkhata://invite/:token` | A7 Accept Invite |
| `rentkhata://bill/:id` | Bill detail (role-aware) |
| `rentkhata://review/:id` | B14 Review Detail (owner) |
| `rentkhata://payment/:id` | Payment/receipt detail |

---

# F. SCREEN COUNT SUMMARY

| Group | Count |
|---|---|
| Auth & Onboarding | 7 |
| Owner | 19 |
| Tenant | 11 |
| Shared/Utility | 3 |
| **Total** | **40** |

**Build-order priority (MVP critical path):**
1. A2, A3, A4, A5 — auth
2. B2, B3 — properties
3. B7, A7 — invite flow
4. B6 — monthly charges + bill generation
5. B1 — owner dashboard
6. C1 — tenant home
7. C5, B13, B14 — screenshot review loop
8. C3, C4 — Razorpay
9. B12 — manual payment
10. Everything else
