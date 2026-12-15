# 99 - Specialist access: Selected Turnus, scoped support access and Health documents

Status: done
Stage: 2
Episode: E9 Trust
Blocked by: 63
Stories: 7, 28, 29, 134, 135, 136, 151

## What to build

Prepare the permission, navigation and privacy foundations required before Stage 2 and Stage 3 specialist roles (`Health`, `Oddíly`, `Vedoucí`) ship:

1. **Selected Turnus and admin home for specialist roles.** Open `GET /selected-turnus` and `PUT /selected-turnus` (and frontend `useSelectedTurnus`) to any admin holding at least one Turnus-scoped read permission (`registrations`, `health`, `oddily`, `vedouci`) instead of requiring `registrations: read` alone. On `/platform` (`AdminHomePage`), show only cards relevant to the admin's permissions (never financial tiles or `"Čeká na vás"` without `registrations: read`, and never show `"K přihláškám ani k táborům nemáte přístup"` when the admin holds `health`, `oddily` or `vedouci`).
2. **Health flag on Document types and `Health: write` editing of health answers.** Add `health: boolean` (default `false`) to `document_types` (configurable by `Camp settings write`). When a Document type has `health: true`:
   - Admins with `registrations: read` and `health: none` see only the requirement status (`missing` / `pending` / `approved` / `returned` / `cleared`), never a download link to the uploaded file (403 on download).
   - Admins with `health: read` can view and download uploads of health-flagged Document types without needing `registrations: read`.
   - Admins with `health: write` can approve, return, upload on behalf of a Guardian, or mark on paper for health-flagged Document types without needing `registrations: write`. All review/view audit actions for health-flagged Document types MUST use the **`health_document.*`** prefix (`health_document.view`, `health_document.approve`, `health_document.return`, `health_document.upload`, `health_document.on_paper`) so `AuditEntryService`'s `action.startsWith('health')` filter automatically hides them from admins without `health: read`.
   - Allow admins with `health: write` to edit existing health-sensitivity Registration/Participant answers (`healthNote` and custom `health: true` fields) through a dedicated health-answers endpoint without requiring `registrations: write`.
3. **Scoped support access.** Add an `areas` column (`permission_area[]`) on the platform table `support_grants` so the Owner chooses which of the five permission areas (`registrations`, `campSettings`, `health`, `oddily`, `vedouci`) the Platform operator may access during the grant, alongside the existing read-only / allow-changes toggle. Default in the UI: all areas except `health` checked (`health` unchecked by default). Enforce the granted areas in `AccessGuard` and `adminAccessOf()` so an operator without `health` in the grant cannot read health answers, health documents, or `health*` audit entries.

## Acceptance criteria

- [x] An admin with `health: read` (and `registrations: none`, `campSettings: none`) can read and update `Selected Turnus` (200) and does not see an empty access-denied home screen.
- [x] A Document type with `health: true` returns status only to `registrations: read` + `health: none` and returns 403 on file download; `health: read` downloads it (audited as `health_document.view`) and `health: write` approves, returns, uploads on behalf or marks on paper without `registrations: write` (all audited as `health_document.*`, hidden from admins without `health: read`).
- [x] An admin with `health: write` and `registrations: read` (or `none`) can update a Participant's health-sensitivity answers and receives 403 when attempting to alter non-health answers.
- [x] Creating a support grant persists the selected permission areas; a grant without `health` returns 403 on health endpoints and strips health answers/files/audit entries for the Platform operator; a grant with `health` allows them and audits with actor Platform operator.
- [x] Tenant isolation: all new/updated endpoints reject cross-Organisation access with 403/404.
- [x] All changes (support grant areas, `DocumentType.health`, health document review, health answer edits) produce audit entries; encrypted values never appear in audit payloads.

## Notes

- Spec sections: Identity, permissions and audit; Documents.
- Codebase seams: `apps/api/src/modules/registrations/participant-list/participant-list.controller.ts` (`Selected Turnus`), `apps/api/src/modules/documents/review/document-review.controller.ts`, `apps/api/src/core/access/access.guard.ts`, `apps/app/src/core/selected-turnus/`, `apps/app/src/features/admin-home/`.
- Issue 83 is already implemented on `dev` (`da47f62`) awaiting browser check; this issue builds cleanly on top of it.

## Comments

### 2026-12-16 - Shipped foundation and review fixes

- Shipped `RequiresAny`, Turnus-scoped `Selected Turnus` access + `SpecialistHomeCard`, `document_types.health` flag + `health_document.*` audited review/download endpoints, dedicated `GET`/`PUT /registrations/:registrationId/health-answers` endpoints + `HealthAnswersEditor`, and `support_grants.areas` (`permission_area[]`) enforcement across `AccessService`, `allows()`, `AccountService`, Organisation settings and Operator console.
- Notable decisions:
  - Migration `20261215231155_specialist_access_and_health_documents` backfills `support_grants.areas` with all non-health areas so any existing active grant safely drops `health` until explicitly re-granted by an Owner.
  - All `registrations: none` health document and health answer workflows are live in the API and ready for the dedicated `/platform/zdravotnik` UI workspace in issue 105; in the current app, Registration detail exposes `HealthAnswersEditor` and health document review/download to admins with `registrations: read` + `health: read/write`.
- Review fixes applied:
  - Prevented health-flag downgrade bypass: clearing `DocumentType.health` (or changing a health requirement to a download) requires `health: write`, and `PUT /camps/:campId/document-types/:documentTypeId` requires `health` explicitly (no default) so callers cannot silently clear it; disabled clearing in `DocumentTypeForm` without `health: write`.
  - Updated `editHealthAnswers` to write only answers via `setParticipantAnswers` (never touching core Participant fields or nullable `birthDate`) and skip emitting a `health_answers.edit` audit entry on no-op requests.
  - Checked `requireDocumentAccess` before `fileId === null` in `downloadUpload` so unauthorized callers receive 403 rather than 404 on paper health uploads.
  - Scoped `HealthAnswersEditor` mutation state per editor tile, switched health upload open action to `<Button variant="link">`, guarded `SpecialistHomeCard` against showing "no Turnus" while loading, and documented in `healthHint` that enabling the flag applies to new views and reviews.
