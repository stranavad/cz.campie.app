# 101 - Camp Setup Wizard (Wave 1: launch registrations)

Status: done
Stage: 2
Episode: E2 Camp setup
Blocked by: 100
Stories: 17, 18, 20, 24, 25, 30, 31, 32

## What to build

Extend `SetupProgressService` (issue 84) into a calm, DB-state-driven 5-step Camp Setup Wizard ("Průvodce nastavením") that guides a new organiser from signup to a ready-to-launch registration page - resumable across days and 100% usable while the Organisation is still `pending` approval:

1. **Coexistence with `pending` approval.** Unify the pending-approval notice with the setup guide in calm Czech copy (_"Organizaci schvalujeme... Mezitím můžete v klidu připravit první tábor"_). Fix `CampWindowBadge` so it never displays green `"Přihlášky otevřené"` while the Organisation is `pending` or the Camp has no published registration form (`latest === null`).
2. **Backend progress expansion (`GET /setup-progress`).** Extend the response (Camp settings read) with signals for the 5 steps of the active Camp: `bankAccount`, `campId`, `campDetails` (description or photo set, or notification emails configured), `turnus`, `registrationForm`, plus a lightweight `wizardCompletedAt` (optional timestamp on Camp set when the organiser finishes Step 5, so Wave 1 does not nag forever).
3. **Linear 5-step guided flow (`/platform/pruvodce` or step bar over existing forms)** linked from `První kroky` on `Přehled`, never forcing a modal trap:
   - **Step 1 - Bankovní účet**: Focused bank account input (Owner only; non-Owners see who sets it) with a live mini preview of a Guardian's QR platba + Variable symbol; Comgate tucked away as optional later.
   - **Step 2 - Stránka tábora a upozornění**: Camp description, optional photo, accent colour with live mini-card preview, and a pre-checked `"Posílat mi e-mail o každé nové přihlášce"` toggle pre-filled with the Owner's email (preventing silent zero-notification setups).
   - **Step 3 - První turnus a cena**: Pre-filled `depositDueDays: 14`; two plain choices simplifying the form (_"Platba najednou"_ vs _"Záloha + doplatek"_, and _"Otevřít hned po schválení"_ vs _"Naplánovat otevření s odpočtem"_); after saving, offers `"+ Přidat další turnus"` pre-filling place/capacity/ages/prices.
   - **Step 4 - Přihlašovací formulář**: Pre-loaded preset fields and declarations; **visibly displays the locked core fields** at the top so organisers do not recreate them; highlights any preset declaration missing a URL or PDF; one clear primary button `"Uložit a zveřejnit přihlášku"` (secondary `"Jen uložit koncept"`).
   - **Step 5 - Náhled očima rodiče & spuštění**: 3-tab live preview using the Camp's **real** data: (a) Public Camp page with working link into the form preview, (b) Registration form preview, (c) Confirmation email preview using real Camp name/contact/bank account + 1-click `"Poslat zkušební e-mail mně"`; closing with a copyable URL (`{subdomain}.campie.cz`) or calm pending-approval badge and `"Hotovo, přejít na přehled"`.

## Acceptance criteria

- [x] `GET /setup-progress` accurately reflects all 5 Wave 1 steps from live DB state and respects Camp settings read (403 without) and tenant isolation.
- [x] Marking Wave 1 complete (`POST /camps/:campId/complete-setup-wizard`) persists `wizardCompletedAt` (Camp settings write, audited) and hides the Wave 1 prompt on `Přehled`.
- [x] All 5 wizard steps work while `organisation.status === 'pending'` without requiring approval.
- [x] `CampWindowBadge` never shows open/green while `organisation.status === 'pending'` or `registrationForm === false`.
- [x] Step 4 clearly shows locked core fields and flags preset declarations missing a link/PDF; Step 5 renders real Camp data in previews (not hardcoded `"Letní tábor"`).

## Notes

- Spec sections: Other; Camp setup.
- Codebase seams: `apps/api/src/modules/organisations/setup-progress/`, `apps/app/src/features/admin-home/components/setup-steps.tsx`, `apps/app/src/features/camps/`.
- Issue 84 is already implemented on `dev` (`e50f4ca`) awaiting browser check; this issue extends it directly.
- Deliberately out of the wizard (YAGNI): Comgate keys, discount codes, sibling discounts, editing all 10 email templates, 2FA enforcement, support access, multiple Camps.

## Comments

Shipped Wave 1 of the Camp Setup Wizard (`/platform/pruvodce`) across schema, API and app:

- **API & schema:** Added nullable `camps.wizard_completed_at` with a backfill migration marking existing live Camps (with an Organisation bank account, a Turnus and a published registration form) already completed; added audited, idempotent `POST /camps/:campId/complete-setup-wizard` (Camp settings write); expanded `GET /setup-progress` with `campDetails` and `wizardCompletedAt` (completed Camps stay selected first); exported `PRESET_DECLARATION_IDS` and `declarationMissingDocument` from `@repo/schema/camps`; updated confirmation email previews and test emails to render the Camp's real name, contact and QR payment block (including the Organisation's real bank account for Owners only, with `Clock`-derived sample due dates).
- **Frontend:** Built the resumable 5-step wizard (`/platform/pruvodce`) linked from `První kroky` on `Přehled` and unified with the calm `pending` approval notice; shared Camp and Organisation settings queries in `core/camps` and `core/organisation-settings` so wizard and full editors share one cache; fixed `CampWindowBadge` so it never shows open/green while `pending` or without a published form; added `LockedCoreFieldsCard` and missing-document warnings on Step 4 and the full registration form builder; added 3-tab real-data preview (public Camp page, interactive form, confirmation email + test send) on Step 5.
- **Review fixes:** Preserved hidden Turnus fields (`closedManually`, `websiteUrl`, `earlyBirdPrice`, `earlyBirdLastDay`, `closesAt`) when editing in Step 3 and required positive deposits in deposit mode; backfilled `wizard_completed_at` for existing live Organisations; restricted real bank account display in confirmation email previews and test emails to Owners only; consolidated duplicate wizard API keys into `core/camps` and `core/organisation-settings`; preserved disabled Step 2 notifications on revisit; replaced native checkboxes with `@/components/ui/checkbox`, removed `as never` casts, and fixed mobile step-bar accessible labels.
