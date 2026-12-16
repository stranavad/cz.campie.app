# 113 - Camp health log: append-only Health incidents, Ticks and Guardian portal sharing

Status: done
Stage: 3
Episode: E14 Health log
Blocked by: 105, 122
Stories: 176, 177, 178, 179, 180, 181, 182, 183

## What to build

Build the encrypted, **append-only** Camp health log backend (Health incidents with encrypted revision history + soft cancellation, Ticks with sequential non-shifting numbering + soft cancellation), opt-in Guardian email notifications, and Guardian portal display:

1. **Append-only encrypted database schema (RLS per Organisation, `apps/api/src/db/health/`).**
   - `health_incidents`: `id` (UUIDv7), `organisation_id`, **`turnus_id`** (FK -> `turnusy`, snapshotted at creation so moving a Registration never moves historical clinical records into the wrong Turnus's log, printout or cleanup!), `participant_id` (FK -> `participants`), `occurred_at` (timestamp), `visible_to_guardians` (boolean default `false`), `notified_guardians_at` (timestamp nullable), `cancelled_at` (timestamp nullable), `cancelled_by_admin_id` (uuid nullable), `encrypted_cancel_reason` (`encrypted()` nullable), `created_at`, `created_by_admin_id`.
   - `health_incident_revisions` (immutable append-only revisions): `id` (UUIDv7), `organisation_id`, `incident_id` (FK -> `health_incidents`), `revision_number` (int, 1, 2, ...), `encrypted_payload` (`encrypted()` bytea sealing `{ description, procedure, signature, guardianDescription }`), `created_at`, `created_by_admin_id`.
     - Editing an incident appends `revision_number + 1`, preserving every earlier encrypted version for legal integrity of the _zdravotnický deník_.
     - Cancelling an erroneous incident sets `cancelled_at`, `cancelled_by_admin_id`, and `encrypted_cancel_reason` (never hard-deleted; cancelled incidents are immediately hidden from Guardians!).
   - `participant_ticks` (append-only; never updated in place for clinical fields and never hard-deleted): `id` (UUIDv7), `organisation_id`, **`turnus_id`** (FK -> `turnusy`, snapshotted at creation), `participant_id`, `sequence_number` (integer persisted per Participant: `1, 2, 3...`, unique `(participant_id, sequence_number)`, assigned under lock so numbers NEVER silently shift even if a Tick is soft-cancelled!), `side` (`'front' | 'back'`), `x_pct` (real `0..100`), `y_pct` (real `0..100`), `removal_status` (`'removed_whole' | 'head_left' | 'to_doctor'`), `found_at` (timestamp), `encrypted_note` (`encrypted()` nullable), `found_by_admin_id`, `cancelled_at` (timestamp nullable), `cancelled_by_admin_id` (uuid nullable), `encrypted_cancel_reason` (`encrypted()` nullable), `created_at`. Correcting a Tick means soft-cancelling it with a reason and creating a new Tick (with the next `sequence_number`), keeping `participant_ticks` truly append-only!
   - **Database-level append-only protection**: Custom migration executes `REVOKE DELETE, TRUNCATE ON health_incidents, health_incident_revisions, participant_ticks FROM campie_app` and `REVOKE UPDATE ON health_incident_revisions FROM campie_app` (matching `consent_signatures` / `consent_withdrawals`). Extend `erase_registration_protected(uuid)` (the `SECURITY DEFINER` function) to delete `health_incident_revisions`, `health_incidents`, and `participant_ticks` on Erasure!
2. **Admin API (`apps/api/src/modules/health/log/`, gated by `@Requires('health', 'read' | 'write')`).**
   - Expose `campHealthLog` in `SWITCHABLE_MODULES`.
   - Unified Turnus timeline endpoint (`GET /turnusy/:turnusId/health-log`, `health: read`): queries strictly by `turnus_id`, returns decrypted latest revisions of Health incidents (with `revisionCount` and expandable prior revisions endpoint) + Ticks sorted newest-first, optional `participantId` filter, optional `includeCancelled` boolean (default `false`), and **writes `health_log.view` audit entry**.
   - Create/correct/cancel Health incident (`health: write`), create/cancel Tick (`health: write`), all audited targeting `targetType: 'participant', targetId: participantId` (`health_log.*`, keeping `health*` prefix, never logging encrypted clinical text) so `erase_registration_protected()` scrubs all entries cleanly.
   - **Opt-in Guardian notification (`notifyGuardians: boolean`, default `false`)**: Only allowed when `visibleToGuardians === true` and not cancelled; enqueues a calm notification email (`health_incident_shared` in `EMAIL_TYPES`, editable per Camp) to both Guardians linking straight into the portal - **strictly NO clinical description, procedure, or diagnosis in the email body**.
3. **Guardian portal API & Camp-Time Mode display.**
   - `GET /portal/registrations/:registrationId/health-incidents`: Returns **only** non-cancelled incidents with `visible_to_guardians = true` for that Registration's Participants, exposing strictly `{ id, participantId, occurredAt, guardianDescription }` (never internal `description`, `procedure`, `signature`, prior revisions, or `cancelled` entries). **Ticks are NEVER returned to Guardians.**
   - Surface shared Health incidents prominently inside the Portal Home Camp-Time Mode block (issue 122) and on the Registration detail with a calm one-tap Camp contact phone button.

## Acceptance criteria

- [x] All clinical text (`description`, `procedure`, `signature`, `guardianDescription`, `note`, `cancelReason`) is stored strictly as ciphertext in PostgreSQL; DB role `campie_app` cannot `DELETE` on `health_incidents`, `health_incident_revisions` or `participant_ticks`, nor `UPDATE` on `health_incident_revisions`; editing an incident appends revision 2 while keeping revision 1 readable to `health: read`.
- [x] Soft-cancelling Tick #1 leaves Tick #2 with `sequenceNumber = 2` (no silent renumbering) and hides cancelled Health incidents from Guardians immediately; moving a Registration to another Turnus leaves earlier log entries bound to their original `turnus_id`.
- [x] Opt-in `notifyGuardians: true` sends a calm portal-link email to both Guardians containing zero clinical text; `notifyGuardians: false` sends no email.
- [x] Guardian portal endpoint returns only `visibleToGuardians = true` non-cancelled incidents (`occurredAt` + `guardianDescription`), never internal wording, never Ticks, and isolates families and Organisations.
- [x] `health: read` views log + history (audited as `health_log.view`) and gets 403 on mutations; `health: none` gets 403 everywhere; `Erasure` deletes all incidents, revisions and Ticks via `erase_registration_protected()` and scrubs all `health_log.*` audit entries.

## Notes

- Spec sections: Health record and Camp health log; Encryption; Emails; Removing a Registration.
- Port from Domino (concepts only; Campie adds encryption, append-only revisions, soft cancellation, persisted Tick numbers, and drops Domino's bulk health-journal email): `apps/api/src/health-incident/`, `apps/api/src/participant-tick/`.

## Comments

- Shipped the encrypted, append-only Camp health log schema (`health_incidents`, `health_incident_revisions`, `participant_ticks`) with RLS per Organisation, DB-level `REVOKE DELETE, TRUNCATE` / column-scoped `UPDATE` grants, a `BEFORE UPDATE` trigger blocking mutations or un-cancellation of soft-cancelled rows, and `erase_registration_protected()` support.
- Added the admin Health log API (`GET /turnusy/:turnusId/health-log`, `GET /health-incidents/:incidentId/revisions`, create/correct/cancel Health incident, create/cancel Tick) gated by `health: read | write` with `health_log.*` audit entries, `campHealthLog` in `SWITCHABLE_MODULES`, and the Camp-editable `health_incident_shared` notification email (carrying zero clinical text, targeting legal Guardians by row id).
- Added the Guardian portal endpoint (`GET /portal/registrations/:registrationId/health-incidents`, legal Guardians only, returning strictly `{ id, participantId, occurredAt, guardianDescription }`) and portal UI inside Camp-Time Mode (`CampTimeCard`), Portal Home (`RegistrationCard`), and Registration detail (`EditPage`) with a one-tap Camp phone link.
- Review hardening: removed `ON DELETE CASCADE` on clinical log foreign keys and mapped Turnus delete FK conflicts to 409 `turnus_has_health_log` (with Czech UI feedback), added DB trigger + check constraint protection against reversing soft-cancellation, sealed `occurredAt` into every encrypted revision payload, gated `notifyGuardians: true` on both `campHealthLog` module and `health_incident_shared` email being enabled (400 `health_incident_notification_unavailable`), aligned `registrations` -> `participants` / log row lock ordering with Erasure/Move, and switched notification jobs to target `guardianId`.
