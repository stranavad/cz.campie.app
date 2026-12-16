# 119 - Post-Turnus cleanup (6-month retention, immediate scan/letter cleanup and reminder)

Status: done
Stage: After the season
Episode: E18 Post-season
Blocked by: 11, 58, 105, 111, 113, 117
Stories: 32, 33

## What to build

Build Owner-only Post-Turnus data cleanup respecting Czech statutory 6-month retention (§ 11 odst. 1 písm. e) zákona č. 258/2000 Sb.) alongside immediate post-Turnus cleanup for Camp letters and Vedoucí criminal-record scans, plus the 6-month Owner reminder email:

1. **Database schema (`apps/api/src/db/camps/`).**
   - Add `cleanup_reminder_sent_at` (`timestamp` nullable) on `turnusy`.
   - Add `turnus_cleanups` table (RLS): `id` (UUIDv7), `organisation_id`, `turnus_id` (FK -> `turnusy`), `categories` (`text[]`), `cleared_by_admin_id`, `cleared_at`.
   - Add a nullable **`cleared_at`** (`timestamp`) column on `document_uploads` (keeping `UPLOAD_STATUSES` strictly `['pending', 'approved', 'returned']` so `'cleared'` is never duplicated in `REQUIREMENT_STATES` and never accepted as a review/upload input!). When `cleared_at IS NOT NULL`, `ChecklistService` and admin/portal DTOs map the requirement state to `'cleared'`.
   - **Protected DB cleanup function (`SECURITY DEFINER`)**: Because `consent_signatures`, `consent_withdrawals`, `health_incidents`, `health_incident_revisions`, and `participant_ticks` have `REVOKE DELETE` for `campie_app`, add a custom migration defining **`cleanup_turnus_protected(p_turnus_id uuid, p_categories text[])`** (`SECURITY DEFINER`, scoped strictly to `current_setting('app.organisation_id', true)::uuid`) that deletes rows from the selected append-only tables for that Turnus after the API service has collected and removed their stored files via `FileService.remove()`.
2. **Cleanup categories & statutory 6-month retention rules (`apps/api/src/modules/camps/cleanup/`, `@Requires('owner')`).**
   - **Immediate post-Turnus categories** (preselected as soon as `now > Turnus.endDate` in Europe/Prague):
     1. `camp_letters`: removes `photo_file_id` objects via `FileService.remove()`, then deletes `camp_letters` and `camp_letter_share_links` for the Turnus.
     2. `vedouci_vypis_scans`: removes `vypis_file_id` stored objects via `FileService.remove()` and nulls `vypis_file_id` on `vedouci_turnusy` for this Turnus **while keeping the metadata verification record (`vypis_status`, `vypis_issue_date`, `vypis_checked_at`, `vypis_checked_by_admin_id`)** (every Turnus assignment owns its own copied file object from issue 111, so deleting Turnus 1's scan never affects Turnus 2).
   - **Statutory 6-month categories** (`statutoryRetainUntil = Turnus.endDate + 6 calendar months` in Europe/Prague): 3. `health_records`: removes attachment files via `FileService.remove()` and deletes `health_records` and `health_record_attachments` for the Turnus. 4. `registration_health_note`: strips `health`-sensitivity answers from `participants.encrypted_answers` / `registrations.encrypted_answers` for the Turnus (resealing remaining encrypted answers such as `birthNumber` if not also cleared). 5. `guardian_uploads`: removes stored `file_id` objects of Guardian-uploaded documents for the Turnus via `FileService.remove()`, nulls `file_id` (if nullable) and sets `cleared_at = now` (keeping checklist satisfied as `Cleared`). 6. `internal_documents`: removes stored files via `FileService.remove()` and deletes `internal_documents` rows for the Turnus. 7. `prihlasky`: removes `participants.prihlaska_file_id` stored objects via `FileService.remove()` and nulls the column. 8. `birth_numbers`: strips `birthNumber` from `participants.encrypted_answers` for the Turnus. 9. `camp_health_log`: deletes `health_incident_revisions`, `health_incidents`, and `participant_ticks` for the Turnus via `cleanup_turnus_protected()`. 10. `signed_consents`: removes stored PDFs via `FileService.remove()` and deletes `consent_withdrawals` and `consent_signatures` for the Turnus via `cleanup_turnus_protected()` (always unchecked by default even after 6 months).
   - **Invoice files (`invoice_files`) are NEVER a cleanup category and are NEVER touched.** Names, payments, price lines, totals and accounting tombstones stay intact.
   - **Repeatable runs**: Cleanup can run immediately after Turnus for immediate categories and again at 6+ months for statutory categories. `GET /turnusy/:turnusId/cleanup` returns per-category item counts, prior cleanup history, `statutoryRetainUntil`, and `beforeStatutoryDeadline` boolean.
   - Audit every cleanup run (`turnus.cleanup` with `categories` list, never personal values).
3. **6-month Owner reminder job (`apps/api/src/modules/housekeeping/`).**
   - Inside `housekeeping.organisation`, find finished Turnusy where `now >= endDate + 6 months` (Europe/Prague), `cleanup_reminder_sent_at IS NULL`, and at least one of the default 6-month categories still holds data.
   - Send one reminder email to all Owners of the Organisation (skipped if suspended) and set `cleanup_reminder_sent_at = now` so it fires at most once per Turnus.
4. **Admin UI (on finished Turnus settings / wrap-up card, Owner only).**
   - Visually separated into **"Bezpečné smazat hned po turnusu"** vs **"Chráněno zákonnou lhůtou 6 měsíců (do {datum})"** (showing warning and unchecked by default before the 6-month date; preselected except `signed_consents` after 6 months), plus calm reassurance box: _"Platby, faktury a celkové přehledy zůstanou zachované."_

## Acceptance criteria

- [x] Only `Owner` can view cleanup preview and run cleanup (non-Owner admins with write permissions get 403); tenant isolation verified.
- [x] Running `vedouci_vypis_scans` removes Turnus 1's stored scan object while preserving `vypis_status`, `vypis_issue_date`, `vypis_checked_at`, and leaving Turnus 2's copied scan intact.
- [x] Running `guardian_uploads` deletes stored upload files and sets `cleared_at` so requirements transition to `Cleared` (checklist stays done).
- [x] Running `signed_consents` and `camp_health_log` succeeds cleanly under the `campie_app` DB role via `cleanup_turnus_protected()` scoped to `app.organisation_id`, leaving `invoice_files`, payment ledger, price lines and Participant names intact.
- [x] Cleanup is repeatable across multiple runs and logs every run in `turnus_cleanups` and `audit_entries`.
- [x] Clock-tested reminder job sends nothing at 3 or 5 months, sends exactly once to all Owners at 6 months when data remains, and sends nothing if already cleaned.

## Notes

- Spec sections: Post-Turnus cleanup; Removing a Registration; Files.
- Legal reference: `apps/web/src/content/kit/guides/poradatel.ts` (§ 11 odst. 1 písm. e) zákona č. 258/2000 Sb.) and `vypis.ts`.
- Codebase seams: `apps/api/src/modules/housekeeping/`, `packages/schema/src/checklist/checklist/checklist.ts` (`REQUIREMENT_STATES`).

## Comments

### 2026-12-16 - Implementation and review fixes

- Shipped Owner-only Post-Turnus cleanup (`GET/POST /turnusy/:turnusId/cleanup`), `turnus_cleanups` history table with RLS and append-only `REVOKE`, `document_uploads.cleared_at` (`UPLOAD_DISPLAY_STATUSES` kept separate from `UPLOAD_STATUSES`), `turnusy.cleanup_reminder_sent_at`, and `cleanup_turnus_protected()` (`SECURITY DEFINER`, scoped to `app.organisation_id`).
- Implemented all 2 immediate (`camp_letters`, `vedouci_vypis_scans`) and 8 statutory 6-month categories (`health_records`, `registration_health_note`, `guardian_uploads`, `internal_documents`, `prihlasky`, `birth_numbers`, `camp_health_log`, `signed_consents`) while keeping `invoice_files`, payments, price lines, Price adjustments, and Participant names untouched.
- Added the 6-month Owner reminder email and housekeeping hook (`sendDueCleanupReminders`), plus the Owner-only Turnus wrap-up card separated into immediate vs 6-month statutory categories with confirmation dialog and history.
- Review hardening: enforced `turnus_not_finished` (409) before `Turnus.endDate` passes in Europe/Prague; scrubbed `consent.sign` and `consent.withdraw` audit entries inside `cleanup_turnus_protected()`; kept `ChecklistService` reporting `cleared` / done for cleaned `health_records`, `signed_consents`, and stripped required answers; made `markReminderSent` atomic (`WHERE cleanup_reminder_sent_at IS NULL`) with SQL cutoff + cheap-count short-circuiting and stamping already-clean Turnusy; added `FOR UPDATE` locks during answer stripping and a share-link cascade guard for moved Participants; switched history join to `leftJoin` for deleted admins; deduplicated frontend default selection via `defaultCleanupSelection`, removed unhandled rejection on mutation failure, and invalidated organisation-scoped queries after cleanup; split integration tests with Turnus-2 survival and direct `campie_app` security assertions.
