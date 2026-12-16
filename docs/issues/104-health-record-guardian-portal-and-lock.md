# 104 - Health record: Guardian portal fill, medications, attachments and lock

Status: done
Stage: 2
Episode: E10 Health
Blocked by: 12, 40, 59, 103, 122
Stories: 143, 144, 145, 146, 147, 154

## What to build

Implement encrypted Health record persistence, medical attachments, Guardian portal filling flow, Turnus-start edit lock, checklist integration, reminders, and Erasure cleanup:

1. **Encrypted storage & optimistic concurrency (`apps/api/src/modules/health/`).**
   - `health_records` (RLS, 1:1 per `participant_id`): `id`, `organisation_id`, `participant_id` (unique), `form_version_id`, `status` (`'in_progress' | 'filled'`, with absence of a row meaning `'not_done'`), `source` (`'digital' | 'paper'`), `version` (integer optimistic concurrency counter incremented on every save), `encrypted_payload` (`encrypted()` bytea sealing all answers + medications JSON using `OrganisationCipher`), `completed_at`, `updated_at`.
   - `health_record_attachments` (RLS): `id`, `organisation_id`, `health_record_id`, `file_id` (FK -> `files`, encrypted via `FileService`, `PDF/JPG/PNG/WebP`, max 10 MiB, max 10 files per Participant), `encrypted_label` (`encrypted()` optional short description), `uploaded_at`, `uploaded_by_actor`. Deleting an attachment deletes both the DB row and the stored encrypted object via `FileService`.
   - Lazy creation on first save or first attachment upload (never on `GET`).
   - Optimistic concurrency: `PUT` carries expected `version`; a mismatch returns `409 health_record_conflict` so two Guardians editing simultaneously never silently overwrite an allergy.
2. **Guardian portal endpoints & lock rules.**
   - Active only when Camp's `healthRecord` module is on and a Health record form version is published.
   - **Strictly `registration_guardians` only** (NOT `access emails` such as relatives/grandparents): only Guardians listed in `registration_guardians` can read (`GET`), save draft (`PUT`), complete (`POST /complete`), and manage attachments (`POST` / `GET download` / `DELETE`) **strictly until `Turnus.startDate` 00:00 Europe/Prague** (computed dynamically from the Registration's current Turnus so moving a Registration updates the lock automatically). `access emails` receive 403 on Health record endpoints. After lock or when `source === 'paper'`, mutations return `403 health_record_locked`.
   - Editing an already-`filled` (`source: 'digital'`) record before `Turnus.startDate` is allowed and keeps `status = 'filled'`.
   - If a newer Health record form version was published while a record is `not_done` or `in_progress`, load the latest version; already-`filled` records stay bound to the version they were completed under.
3. **Checklist, open-items reminder & Erasure integration.**
   - Replace the hardcoded `healthRecord: null` placeholder in `ChecklistService.ofLoaded()` (`apps/api/src/modules/registrations/checklist/services/checklist.service.ts`) with real batch-loaded Health record completion (`complete: status === 'filled'`), plus surface the soft deadline (`Turnus.startDate - completeByDaysBeforeStart`).
   - `OpenItemsReminderService` automatically includes unfinished Health records (`status !== 'filled'`) via `isOpenForGuardians()`.
   - Add `health_records` and `health_record_attachments` (and their `fileId`s) to `ErasureRepository.listFilesOf()` and `ErasureRepository.erase()`.
   - Audit every Guardian create/update/complete/attachment action (`health_record.*`, keeping `health*` prefix, targeting `targetType: 'participant', targetId: participantId` so `erase_registration_protected()` scrubs them automatically on erasure, never logging encrypted values or attachment labels).
   - Replace the `{ inProgressCount: 0, filledCount: 0 }` placeholder in `HealthFormRepository.getPublishImpact()` with the real database count of `in_progress` and `filled` Health records for the Camp so publishing a new Health record version warns admins before confirming.
4. **Guardian portal UI (`/portal/$registrationId/zdravotni-list`).**
   - Accessible from the flipped Portal Home checklist with `?dite=<participantId>` deep link.
   - Explicit `"Uložit rozpracované"` vs prominent `"Dokončit a odeslat zdravotníkovi"` (validating required fields and inline medication validation - never silently dropping incomplete medication rows), `sessionStorage` draft backup + unsaved-changes leave guard.
   - For multi-child Registrations, add 1-click **`"Zkopírovat pediatra a pojišťovnu od {sourozenec}"`** helper.
   - After `Turnus.startDate 00:00` (or when `source === 'paper'`), show read-only view with a calm reassurance banner (_"Změny v den odjezdu nahlaste přímo zdravotníkovi při nástupu"_) and one-tap Camp contact phone.

## Acceptance criteria

- [x] Health record payload and attachments are stored strictly as ciphertext in PostgreSQL and `FileStorage`; plaintext allergy/medication strings never appear in DB columns or audit entries.
- [x] Optimistic concurrency rejects stale `version` writes with `409 health_record_conflict`.
- [x] Guardian mutations succeed before `Turnus.startDate` 00:00 Europe/Prague (clock-tested) and return `403 health_record_locked` at/after `startDate` 00:00 or when `source === 'paper'`; moving the Registration to a later Turnus unlocks it again.
- [x] Deleting an attachment removes both DB row and encrypted file object; `Erasure` wipes Health record rows, attachment files and scrubs all `health_record.*` audit entries cleanly.
- [x] `access emails` receive 403 on Health record read and write endpoints; only `registration_guardians` can access them.
- [x] `ChecklistService` reports `health_record` open when `not_done`/`in_progress` and done when `filled`; `OpenItemsReminderService` includes unfinished Health records.
- [x] Tenant isolation & Guardian family isolation: Guardian A cannot read or mutate Family B's Health record or attachments.
- [x] `HealthFormRepository.getPublishImpact()` returns real `inProgressCount` and `filledCount` for the Camp, verified on `GET /camps/:campId/health-form` and `POST /camps/:campId/health-form/publish`.

## Notes

- Spec sections: Health record and Camp health log; Encryption; Files; Removing a Registration.
- Port from Domino: `apps/api/src/participant-health/services/participant-health.service.ts` (fix Domino's silent medication-drop and orphaned S3 delete bugs).
- Codebase seams: `apps/api/src/modules/registrations/checklist/services/checklist.service.ts`, `packages/schema/src/checklist/checklist/checklist.ts`, `apps/api/src/modules/registrations/erasure/`.

## Comments

Shipped encrypted Health record persistence, medical attachments, Guardian portal flow, Turnus-start/paper lock, checklist and reminder integration, publish-impact counts, and Erasure cleanup:

- Added RLS-protected `health_records` and `health_record_attachments` tables with ciphertext payload/label columns (`OrganisationCipher`), `FileService` encrypted attachment storage, lazy creation on first save/upload, and optimistic concurrency (`version` check returning `409 health_record_conflict`).
- Implemented Guardian portal endpoints strictly for `registration_guardians` (returning `403 health_record_guardian_only` for `access emails`, hiding Health record links/checklist items from `access emails` on Portal Home), dynamic lock at `Turnus.startDate 00:00 Europe/Prague` or `source === 'paper'`, form version pinning for `filled` records while upgrading `not_done`/`in_progress` records, and `health_record.*` audit entries targeting `participant`.
- Replaced placeholders in `ChecklistService.ofLoaded()` (with soft `completeByDate`), `ErasureRepository`, and `HealthFormRepository.getPublishImpact()`, and resolved custom Health record question labels in `AuditEntryService`.
- Built `/portal/$registrationId/zdravotni-list` with `?dite=` deep linking, explicit draft vs complete actions, inline medication validation, 1-click sibling insurer/GP copy, `sessionStorage` draft backup (cleared on logout/401) + leave guard, dual-choice 409 conflict recovery (reload latest vs keep local edits on latest version), and locked read-only view with one-tap Camp phone.
- Review fixes: moved guardian authorization ahead of `lockById` in mutations, aligned `health_record_attachments.file_id` with schema FK conventions and regenerated the migration, replaced type assertions with Zod parsing and type guards, tightened `ChecklistService` status typing and multipart client serialization, resolved custom Health record audit labels, and cleared local health drafts on logout and 401.
