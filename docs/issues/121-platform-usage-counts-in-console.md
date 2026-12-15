# 121 - Platform usage counts in Operator console

Status: ready-for-agent
Stage: After the season
Episode: E18 Post-season
Blocked by: 11, 21
Stories: 5

## What to build

Surface per-Organisation usage counts (registered Participants per Turnus, active Camp modules, and stored file bytes) in the Platform operator console while strictly preserving PostgreSQL RLS isolation:

1. **Platform summary table (`apps/api/src/db/platform/`, added to `platform-tables.ts`).**
   - Table `organisation_usage_turnusy` (platform table, same RLS-safe pattern as `mail_statistics`): `organisation_id` (**FK -> `organisations(id) ON DELETE CASCADE`** so rejecting a pending Organisation deletes usage rows cleanly), `camp_id`, `camp_name`, `camp_modules` (`camp_module[]`), `turnus_id`, `turnus_name`, `turnus_start_date`, `turnus_end_date`, `registered_participants` (int), `cancelled_participants` (int), `updated_at`.
   - Add `stored_file_bytes` (`bigint` default `0`) and `usage_updated_at` (`timestamp` nullable) on `organisations` (or a sibling `organisation_usage_totals` platform table with `ON DELETE CASCADE`).
2. **Hourly refresh inside `housekeeping.organisation` (`apps/api/src/modules/housekeeping/`).**
   - Inside each Organisation's existing RLS-scoped `tidyOrganisation()` unit of work, aggregate exact counts of Registered and Cancelled Participants per Turnus, each Camp's enabled `modules`, and `SUM(files.size)` for that Organisation, then upsert the platform summary rows (deleting rows for removed Turnusy/Camps).
   - Zero cross-tenant queries from the platform unit of work; zero personal data stored in the platform summary tables.
3. **Operator console API & UI (`apps/api/src/modules/console/`, `apps/app/src/features/console/`).**
   - Extend `ConsoleOrganisationService` to read `organisation_usage_turnusy` and stored file bytes inside the console's platform unit of work.
   - Display per-Organisation summary in the console (total Registered Participants, active modules badges, per-Turnus breakdown expandable/detail view, and storage usage in MB/GB) so the Platform operator can set pricing after the pilot.

## Acceptance criteria

- [ ] `housekeeping.organisation` accurately computes and upserts Registered/Cancelled Participant counts per Turnus, active Camp modules, and stored file bytes for each Organisation inside its own RLS unit of work.
- [ ] Operator console returns usage counts for every Organisation reading strictly from platform tables (no Participant names, emails, or personal data returned).
- [ ] Non-operator admins receive 403 on console endpoints; rejecting a pending Organisation cleans up any usage rows cleanly.

## Notes

- Spec sections: Tenancy; User Stories (5).
- Codebase seams: `apps/api/src/db/platform-tables.ts`, `apps/api/src/modules/housekeeping/services/housekeeping.service.ts`, `apps/api/src/modules/console/organisation/services/console-organisation.service.ts`.
