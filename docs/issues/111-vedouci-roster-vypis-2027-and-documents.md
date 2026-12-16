# 111 - Vedoucí: Camp roster, Turnus & Oddíl assignment, 2027 výpis check and encrypted documents

Status: done
Stage: 3
Episode: E13 Vedoucí
Blocked by: 12, 99, 100, 109
Stories: 167, 170, 171, 172, 173, 175

## What to build

Build the Camp-scoped Vedoucí staff module, per-Turnus assignments (replacing Domino's `Active` flag), 2027 _výpis z rejstříku trestů pro práci s dětmi_ verification with optional encrypted scans, encrypted Leader documents with hard deletion, and Oddíly Vedoucí assignment wiring:

1. **Database schema (RLS per Organisation, `apps/api/src/db/vedouci/`).**
   - `vedouci` (Camp-scoped per spec, Oddíly and Vedoucí section): `id` (UUIDv7), `organisation_id`, `camp_id`, `first_name` (required), `last_name` (required), `role` (free text nullable), `birth_date` (`date` nullable), `encrypted_birth_number` (`encrypted()` nullable - free text, no strict Czech checksum for foreign/pre-1954 staff), `address` (nullable), `email` (nullable), `phone` (nullable), `bank_account` (nullable), `created_at`, `updated_at`. No `wage`, no `active` flag, no login relation.
   - `vedouci_turnusy` (per-Turnus assignment + 2027 _výpis_ check): `id`, `organisation_id`, `vedouci_id` (FK -> `vedouci`), `turnus_id` (FK -> `turnusy`), unique `(vedouci_id, turnus_id)`, plus **2027 výpis verification columns**:
     - `vypis_status`: `'missing' | 'exempt_pedagogical' | 'exempt_health' | 'verified'`
     - `vypis_issue_date`: `date` nullable
     - `vypis_checked_at`: `timestamp` nullable
     - `vypis_checked_by_admin_id`: `uuid` nullable
     - `vypis_file_id`: `uuid` nullable FK -> `files` (optional encrypted scan via `FileService`, **each Turnus assignment owns its own independent encrypted file object**).
   - `vedouci_documents`: `id`, `organisation_id`, `vedouci_id` (FK -> `vedouci`), `name` (display name, default filename without extension, renameable), `file_id` (FK -> `files`, encrypted via `FileService`, `PDF/JPG/PNG/WebP`, max 10 MiB), `created_at`.
   - **`oddil_vedouci`** (owned here, referencing issue 109's `oddily`): `id`, `organisation_id`, `turnus_id`, `oddil_id`, `vedouci_id`, unique `(turnus_id, vedouci_id)` (at most 1 Oddíl per Vedoucí per Turnus, multiple Vedoucí per Oddíl), with **composite FKs `(turnus_id, oddil_id) -> oddily(turnus_id, id) ON DELETE CASCADE` and `(vedouci_id, turnus_id) -> vedouci_turnusy(vedouci_id, turnus_id) ON DELETE CASCADE`** so removing a Vedoucí from a Turnus cascades their Oddíl assignment automatically and a Vedoucí can never be assigned to an Oddíl of a Turnus they do not work at. Extend `GET /turnusy/:turnusId/oddily` (from 109) to include assigned Vedoucí `{ id, firstName, lastName, role }` and expose assign/unassign Vedoucí endpoints under `oddily: write` (never requiring `vedouci: read`).
   - **No orphaned files on delete**: Never rely on DB `ON DELETE CASCADE` to clean up stored files! Deleting a Leader document, removing a Vedoucí from a Turnus (with a `vypis_file_id`), deleting a Vedoucí, or deleting a Turnus MUST gather all `file_id`s first and delete them through `FileService.remove()` (matching `ErasureService`).
   - **File copy helper**: Add `FileService.copy(fileId)` (decrypts and re-encrypts into a new stored object + `files` row inside the active Organisation) so 1-click _výpis_ carryover creates an independent copy cleanly.
2. **Pure 2027 _výpis_ validity helper (`@repo/schema/vedouci`).**
   - Validates `vypis_issue_date` strictly against **`Turnus.startDate`** (valid if `vypis_issue_date <= turnus.startDate` and `vypis_issue_date >= turnus.startDate - 3 calendar months` in Europe/Prague, never drifting against `today` during later KHS inspections!).
   - Returns clear compliance state: `'ok' | 'exempt' | 'expired_for_turnus' | 'missing'`.
3. **API (`apps/api/src/modules/vedouci/`, gated by `@Requires('vedouci', 'read' | 'write')`).**
   - CRUD for Camp Vedoucí, Turnus assignment ticking (`PUT /vedouci/:id/turnusy`), deleting a Vedoucí hard-deletes their record plus all Leader documents and _výpis_ scan files from storage.
   - **2027 _výpis_ endpoints (`vedouci: write`)**: record exemption or `issueDate` + optional encrypted scan upload; 1-click **"Přenést výpis / výjimku ze staršího turnusu"** endpoint (`POST /vedouci/:id/turnusy/:turnusId/carryover-vypis`) copying exemption or `issueDate` + duplicating the encrypted scan object when still valid for the target `Turnus.startDate`.
   - **Leader documents (`vedouci: read` download, `vedouci: write` upload/rename/delete)**: `DELETE` immediately removes both the DB row and the stored object via `FileService` (US 173).
   - Expose `vedouci` module switch on Camp. Audit every create/update/delete, _výpis_ verification, and sensitive `birthNumber` view/edit (`vedouci.*`).
4. **Admin UI (`Vedoucí` under Tábory a tým sidebar group).**
   - Roster filterable by Selected Turnus (default) or "Všichni vedoucí tábora", showing clear compliance badges for the 2027 _výpis_ (`Ověřeno`, `Výjimka`, `Starší než 3 měsíce`, `Chybí`).
   - Detail screen with personal fields (short GDPR hint next to optional `Rodné číslo`), Turnus checkboxes, _výpis_ verification card (with 1-click carryover button and encrypted scan upload + clear note that scans are stored encrypted and can be cleaned right after Turnus), and Leader documents list (upload, rename, download, confirm hard-delete).
   - Wire assigned Vedoucí chips (and assign/unassign controls for `oddily: write`, read-only names for `oddily: read`) into the Oddíly board column headers when the `vedouci` module is on (deferred from issue 110).

## Acceptance criteria

- [x] Pure unit tests verify 2027 _výpis_ 3-month validity anchored to `Turnus.startDate` (valid on exact boundary, expired 1 day earlier, stable when `today` is months after camp).
- [x] `birthNumber`, _výpis_ scans, and Leader documents are stored strictly encrypted; deleting a Leader document or Vedoucí removes stored objects from `FileStorage` immediately.
- [x] Carryover from Turnus 1 to Turnus 2 uses `FileService.copy()` to create an independent stored file copy so deleting Turnus 1's scan leaves Turnus 2's scan intact; deleting a Vedoucí, Leader document or Turnus assignment removes all associated stored files via `FileService.remove()` with zero orphans in `FileStorage`.
- [x] Removing a Vedoucí from a Turnus removes their `oddil_vedouci` assignment in that Turnus automatically; assigning a Vedoucí to an Oddíl of a Turnus they do not work at is rejected.
- [x] `vedouci: read` views roster and downloads documents, gets 403 on mutations; `vedouci: none` gets 403 (while `oddily: read` still sees only `{ id, firstName, lastName, role }` on the Oddíly board).
- [x] Tenant isolation and audit entries verified; encrypted `birthNumber` values never appear in audit payloads.

## Notes

- Spec sections: Oddíly and Vedoucí; Encryption; Files.
- Legal reference: `apps/web/src/content/kit/guides/vypis.ts` (§ 10 odst. 4 zákona č. 258/2000 Sb., effective 2027-01-01).
- Port from Domino: `apps/api/src/camp-leader/camp-leader.controller.ts`, `camp-leader.service.ts` (drop `wage`, `active`, and DPP/volunteer contracts which are Out of Scope).

## Comments

### 2026-12-16 - Shipped

- Added RLS-protected tables `vedouci`, `vedouci_turnusy`, `vedouci_documents`, and `oddil_vedouci` with composite Organisation-scoped foreign keys (cascading `oddil_vedouci` when a Vedoucí is removed from a Turnus) and a custom `SECURITY DEFINER` migration (`scrub_vedouci_audit_entries`) to scrub personal data from append-only `audit_entries` on hard deletion.
- Added pure 2027 _výpis_ validity helpers in `@repo/schema/vedouci` anchored strictly to `Turnus.startDate` (3 calendar months) and `FileService.copy()` for independent encrypted scan carryover across Turnusy.
- Built the Vedoucí API (`apps/api/src/modules/vedouci/`), extended `GET /turnusy/:turnusId/oddily` and `PUT /turnusy/:turnusId/oddily/vedouci/:vedouciId/assignment` under `oddily` permissions (exposing only `{ id, firstName, lastName, role }`), and wired the `vedouci` module switch, Selected Turnus flag, Admin UI roster/detail pages, and Oddíly board Vedoucí chips.
- Review fixes applied before commit: switched `PATCH /vedouci/:id` to true partial updates so omitted fields never wipe `birthNumber` or contacts; added `scrub_vedouci_audit_entries` on Vedoucí deletion; locked the Turnus row and used atomic `DELETE ... RETURNING vypis_file_id` in `TurnusService.remove` to prevent orphaned scans; locked the Vedoucí row on document mutations; changed `PUT /vedouci/:id/turnusy` to return assignments without decrypting `birthNumber` and updated detail query cache in-place to avoid spurious `view_birth_number` audit entries; removed checker email and Platform operator admin id from `vypisCheckedBy`; added future-date and exemption issue-date validation; expanded permission and tenant-isolation tests.
