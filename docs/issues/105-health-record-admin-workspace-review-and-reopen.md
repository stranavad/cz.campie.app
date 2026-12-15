# 105 - Health record: `/platform/zdravotnik` workspace, review, paper handover and reopen

Status: ready-for-agent
Stage: 2
Episode: E10 Health
Blocked by: 99, 104
Stories: 148, 149, 150, 151, 152

## What to build

Build the dedicated clinical workspace `/platform/zdravotnik` for admins with `Health` permissions, full admin Health record management (direct edit, paper handover, reopen + email), view auditing, and Health columns in exports:

1. **Dedicated Health API (`apps/api/src/modules/health/`, gated on `@Requires('health', 'read' | 'write')`).**
   - **Turnus clinical list (`GET /turnusy/:turnusId/health-records`, `health: read`)**: Works **without `registrations: read`**. Returns Registered Participants of the Turnus with minimum clinical identity and emergency contact (`firstName`, `lastName`, `birthDate`, `ageOnStart`, `oddil` when available, `birthNumber` decrypted, `insurer`, `guardians: [{ name, phone }]`), Health record status (`not_done | in_progress | filled`, `source`), summary triage flags computed in memory after decryption (`hasCave`, `hasEpipen`, `hasAllergies`, `hasMedications`, `hasDiet`, `swimmer`, `bedwetting`), plus status of health-flagged E8 Document requirements (`Posudek`, `Bezinfekčnost`). **Writes a `health_record.list_view` audit entry (target `turnus`) on every request.**
   - **Participant Health detail (`GET /participants/:participantId/health-record`, `health: read`)**: Returns full decrypted Health record, attachments (with 5-min signed download links), registration-form `healthNote` (read-only if present), health-flagged E8 documents, and clinical emergency header. **Every view writes a `health_record.view` audit entry.**
   - **Direct admin edit (`PUT /participants/:participantId/health-record`, `health: write`)**: Allows creating, filling, or directly editing a Health record - **including editing a `Filled` record on/after `Turnus.startDate` without reopening it and without sending any reopen email**.
   - **Mark on paper (`POST /participants/:participantId/health-record/on-paper`, `health: write`)**: Sets `status = 'filled'`, `source = 'paper'` (satisfies checklist, locks Guardian online edits until reopened).
   - **Reopen (`POST /participants/:participantId/health-record/reopen`, `health: write`)**: Moves `filled` (digital or paper) back to `in_progress` (preserving existing answers, resetting `source = 'digital'`), opens the checklist item again, and enqueues the new Camp-configurable **`health_record_reopened`** email to both Guardians carrying an optional admin note (add `health_record_reopened` to `EMAIL_TYPES` with default Czech text, editable on `Tábory -> E-maily` only when `healthRecord` is enabled).
   - **Admin attachment management (`health: write`)**: Upload/delete attachments on a Participant's Health record.
2. **Participant export integration.**
   - Extend `ParticipantExportService` to include Health record columns (standard fields + medications summary + custom health fields) **only when `includeHealth` is true (`health: read`)**, auditing `sensitiveColumns`. Without `health: read`, Health record columns are completely absent.
3. **Admin UI (`/platform/zdravotnik` + Registration detail integration).**
   - Add `Zdravotník` to sidebar navigation under the Turnus group whenever `membershipAllows(membership, 'health', 'read')` (and at least one Camp uses health features).
   - Triage filters at top: **CAVE / EpiPen**, **Pravidelné léky**, **Alergie / diety**, **Neplavci**, **Nevyplněno / Rozpracováno**, **Na papíře**, plus search by child name.
   - **Critical UI fix vs Domino**: Always display the prominent red EpiPen alert whenever `hasEpipen === true`, even when `cave` text is empty!
   - Emergency 155 header card on detail with child's `birthNumber`, `insurer`, CAVE/EpiPen/allergies/meds, and one-tap `tel:` Guardian phone buttons.
   - Clear visual separation between _Zdravotní list_ (E10), _Posudek od lékaře_ (E8 health doc), and _Bezinfekčnost_ (E8 health doc), with approve/return/on-paper actions inline for `Health: write`.
   - On `RegistrationDetailPage`, render a compact Health record status link (for `health: read` only; completely invisible without `health: read`) and visually highlight any registration-form `health` answers in a distinct card instead of mixing them with t-shirt size.

## Acceptance criteria

- [ ] A `Health: read`-only admin (`registrations: none`, `campSettings: none`) can load the Turnus Health list, view a Participant's Health record and emergency contacts, and receives 403 on write/reopen/on-paper and on financial/registration endpoints.
- [ ] Every `GET` of the Turnus clinical list writes `health_record.list_view` and every `GET` of a Participant's Health record writes `health_record.view`; audit entries starting with `health` remain hidden from admins without `health: read`, and Participant-targeted audit entries are scrubbed on erasure.
- [ ] `Health: write` can edit a `Filled` Health record directly after `Turnus.startDate` without sending `health_record_reopened`.
- [ ] Reopening a `Filled` Health record sets `in_progress`, preserves answers, sends `health_record_reopened` with the optional note to both Guardians (respecting the Camp's email switch), and audits `health_record.reopen`.
- [ ] Marking `on-paper` sets `filled` + `source: 'paper'`, marks checklist done, and locks Guardian online edits until reopened.
- [ ] Exports omit all Health record columns when started by an admin without `health: read`, and include + audit them with `health: read`.
- [ ] Tenant isolation verified on all endpoints.

## Notes

- Spec sections: Health record and Camp health log; Identity, permissions and audit; Export; Emails.
- Port from Domino: `apps/portal/src/components/admin/AdminHealthRecordCard.vue` (avoid its `v-if="cave"` wrapping `hasEpipen` bug!).
- Codebase seams: `apps/api/src/modules/organisations/audit-log/services/audit-entry.service.ts` (`action.startsWith('health')`), `packages/schema/src/emails/email-type/email-types.ts`, `apps/api/src/modules/registrations/participant-export/`.
