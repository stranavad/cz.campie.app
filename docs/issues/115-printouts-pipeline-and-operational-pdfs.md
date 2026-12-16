# 115 - Printouts: Nástupní listina, Nesouhlasy, Oddíly and Karta oddílu

Status: done
Stage: 3
Episode: E15 Printouts
Blocked by: 55, 104, 106, 109, 111
Stories: 184, 185, 186

## What to build

Build the `Tisk` admin screen and the four non-clinical operational PDF printouts on top of issue 106's shared asynchronous `generated_pdf_jobs` pipeline (all excluding Cancelled Participants, rendered via React -> Gotenberg -> encrypted `FileService`, download links expiring after 1 hour and files swept by hourly housekeeping within at most 2 hours):

1. **Printouts UI (`Tisk` under Turnus sidebar group).**
   - Lists available printouts based on enabled Camp modules and the admin's permissions; lets admins trigger multiple printouts independently on issue 106's `generated_pdf_jobs` pipeline; once `ready`, displays an explicit clickable **`"Otevřít PDF"`** button (never relying solely on async `window.open()` which mobile browsers popup-block).
2. **Four operational PDF templates (all excluding Cancelled Participants, branded with Organisation identity & Camp branding where appropriate):**
   - _**Nástupní listina**_ (`Registrations: read`):
     - Landscape A4, grouped by boarding place with a **page break per boarding place** (plus `"Vlastní doprava"` / `"Neuvedeno"` when transport is on, or one alphabetical list when transport is off), filterable to a single boarding place in UI.
     - Header: Turnus name, boarding place, headcount, generation timestamp.
     - Columns: `#`, `Příjmení a jméno`, **`Oddíl`** (when `oddily` module is on), `Zákonný zástupce`, **`Telefon`**, up to **5 dynamic checklist columns** (Payment + active Consents + Health record + required Documents; automatically switching to a single compact `"Chybí"` tag column when a Camp has >5 items so landscape A4 never overflows), plus **2 blank pen check-in boxes (`[ ] Nástup`, `[ ] Bezinfekčnost`)**.
     - Never leaks any clinical text (shows only Health record `done/open` status).
   - _**Přehled nesouhlasů**_ (**accessible to `Registrations: read` OR `Oddíly: read`**):
     - Landscape A4; reads current Consent signatures of Registered Participants.
     - Three clear blocks: (1) prominent **"Odvolané souhlasy"** (`Withdrawn`), (2) **"Nepodepsané souhlasy"** (`unsigned` - so leaders never assume consent without a signature), (3) declined `yes_no` items grouped by Consent -> item (most declined first).
     - Prints each Participant's **Oddíl** next to their name (when `oddily` is on).
   - _**Přehled oddílů**_ (`Oddíly: read`, requires `oddily` module on):
     - Landscape A4, one column per Oddíl in board order with **assigned Vedoucí names** in the header, count, `X♂ / Y♀`, `min-max` and average age, and Czech-sorted Participant rows with gender + `Age on start`. Wraps cleanly into multi-row grids across pages when a Turnus has >6 Oddíly.
   - _**Karta oddílu**_ (`Oddíly: read`, requires `oddily` module on):
     - **1x A4 sheet per Oddíl**: Oddíl name + assigned Vedoucí, Participant list with `Age on start`, non-clinical **`Nefotit`** flag (from declined/withdrawn/unsigned Consents), and a clean blank grid across Turnus dates for daily attendance / bodování. **Guardian phone column is included ONLY when the requesting admin also holds `Registrations: read`** (omitted cleanly when `Registrations: none` so Guardian contact data never leaks across permission boundaries).

## Acceptance criteria

- [x] Requesting any printout reuses `generated_pdf_jobs` (issue 106), renders asynchronously, stores an encrypted PDF via `FileService`, refuses download past `expires_at` (1h), and sweeps files via housekeeping.
- [x] _Nástupní listina_ groups by boarding place with page breaks, filters to one place when requested, renders dynamic columns up to 5 and switches cleanly to compact `"Chybí"` above 5, includes Oddíl, Guardian phone and blank check-in boxes, and excludes Cancelled Participants.
- [x] _Přehled nesouhlasů_ is accessible to `oddily: read` (even with `registrations: none`), renders Withdrawn, Unsigned, and declined `yes_no` blocks with each child's Oddíl.
- [x] _Přehled oddílů_ includes assigned Vedoucí names and wraps >6 Oddíly cleanly; _Karta oddílu_ renders 1 sheet per Oddíl with _Nefotit_ flags and Turnus-day grid, including Guardian phones only when the admin holds `registrations: read`.
- [x] Permissions enforced per printout kind (`none` -> 403); tenant isolation and audit entries verified.

## Notes

- Spec sections: Generated documents and printouts; Oddíly and Vedoucí.
- Port from Domino (layout inspiration; Campie generalizes boarding places, Consents, dynamic checklist columns, and async rendering): `packages/printouts/src/printouts/NastupniListina.tsx`, `NesouhlasyOverview.tsx`, `OddilyOverview.tsx`.
- Note: Do NOT port Domino's bulk child _Bezinfekčnost_ bus sheet (`BezinfekcnostOverview.tsx`) in v1; individual pre-filled _Bezinfekčnost_ lives in issue 106.

## Comments

Shipped the `Tisk` admin screen (`/platform/tisk` under the Turnus sidebar group) and all four non-clinical operational Turnus PDF printouts on top of the shared asynchronous `generated_pdf_jobs` pipeline (encrypted via `FileService`, 1-hour expiry cutoff, hourly housekeeping sweep, and `printout.create` audit entries):

- **Shared schema & pure builders (`@repo/schema/printouts`)**: contracts for `GET /turnusy/:turnusId/printouts` and the four `POST /turnusy/:turnusId/printouts/*` endpoints plus pure domain builders (`buildNastupniListina`, `buildNesouhlasyOverview`, `buildOddilyOverview`, `buildKartaOddilu`, `chunkOddilyPages`, `turnusDateColumns`) with 6 unit test suites.
- **API (`apps/api/src/modules/printouts/`)**: `PrintoutsController`, `PrintoutsService`, and landscape A4 React templates for _Nástupní listina_ (boarding-place page breaks, optional single-place filter, <=5 dynamic checklist columns with compact `"Chybí"` fallback, Oddíl, Guardian phone, check-in boxes, zero clinical text), _Přehled nesouhlasů_ (`registrations: read` or `oddily: read`, Withdrawn/Unsigned/declined `yes_no` blocks with Oddíl), _Přehled oddílů_ (assigned Vedoucí, gender/age stats, >6 Oddíly page wrap), and _Karta oddílu_ (1 sheet per Oddíl, `Nefotit` badge, Turnus daily grid, Guardian phones strictly gated by `registrations: read`).
- **Frontend (`apps/app/src/features/printouts/`)**: `/platform/tisk` page with per-printout cards, independent async PDF job buttons with explicit `"Otevřít PDF"` + `"Vygenerovat znovu"` controls, and boarding-place picker for _Nástupní listina_.
- **Review fixes**: extended `ErasureRepository.erase` to wipe Turnus-level `generated_pdf_jobs` (`turnus_id = ? AND participant_id IS NULL`) and their encrypted objects on Registration Erasure while preserving other Participants' individual PDF jobs; added exhaustive per-kind permission re-checks to `GeneratedPdfJobService.getForAdmin` (including `includeGuardianPhones` requiring `registrations: read`); fixed compact `"Chybí"` React key uniqueness and surfaced withdrawal dates in _Přehled nesouhlasů_; expanded integration tests for cross-area denials, revoked-permission polling, per-kind audit payloads, and Erasure cleanup.
