# 99 - Specialist access: Selected Turnus, scoped support access and Health documents

Status: ready-for-agent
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

- [ ] An admin with `health: read` (and `registrations: none`, `campSettings: none`) can read and update `Selected Turnus` (200) and does not see an empty access-denied home screen.
- [ ] A Document type with `health: true` returns status only to `registrations: read` + `health: none` and returns 403 on file download; `health: read` downloads it (audited as `health_document.view`) and `health: write` approves, returns, uploads on behalf or marks on paper without `registrations: write` (all audited as `health_document.*`, hidden from admins without `health: read`).
- [ ] An admin with `health: write` and `registrations: read` (or `none`) can update a Participant's health-sensitivity answers and receives 403 when attempting to alter non-health answers.
- [ ] Creating a support grant persists the selected permission areas; a grant without `health` returns 403 on health endpoints and strips health answers/files/audit entries for the Platform operator; a grant with `health` allows them and audits with actor Platform operator.
- [ ] Tenant isolation: all new/updated endpoints reject cross-Organisation access with 403/404.
- [ ] All changes (support grant areas, `DocumentType.health`, health document review, health answer edits) produce audit entries; encrypted values never appear in audit payloads.

## Notes

- Spec sections: Identity, permissions and audit; Documents.
- Codebase seams: `apps/api/src/modules/registrations/participant-list/participant-list.controller.ts` (`Selected Turnus`), `apps/api/src/modules/documents/review/document-review.controller.ts`, `apps/api/src/core/access/access.guard.ts`, `apps/api/src/core/access/admin-access.ts`, `apps/app/src/core/selected-turnus/`, `apps/app/src/features/admin-home/`.
- Issue 83 is already implemented on `dev` (`da47f62`) awaiting browser check; this issue builds cleanly on top of it.
