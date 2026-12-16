# 103 - Health record: schema, standard field catalogue and Camp configuration

Status: done
Stage: 2
Episode: E10 Health
Blocked by: 28, 30, 99
Stories: 139, 140, 141, 142, 153

## What to build

Build the pure Health record catalogue and the Camp-level versioned Health record configuration (backend + admin settings UI):

1. **Pure Health record catalogue (`@repo/schema/health`).**
   - Define `HEALTH_FIELD_CATALOGUE` reusing `@repo/schema/form-engine`'s `StandardFieldSpec` pattern with stable platform keys matching Domino's preset: `insurer` (Czech public insurer code list + `'other'` with `insurerOther`), `gpName`, `gpPhone`, `cave` (life-threatening conditions), `hasEpipen` (`yes_no`), `allergiesFood`, `allergiesInsect`, `allergiesMedication`, `allergiesOther`, `dietRestrictions`, `bedwetting` (`yes_no`), `swimmer` (`yes` / `weak` / `no`), `chronicConditions`, `psychologicalNotes`, `additionalInfo`.
   - Every Health record field (standard and custom) carries `sensitivity: 'health'` unconditionally and cannot carry surcharges.
   - Define dedicated, configurable built-in section toggles (outside the flat registration form engine) for **Medications** (`off` / `optional` / `required`; schema: array up to 20 items of `{ name, dosage, purpose?, selfAdminister }`) and **Medical attachments** (`off` / `optional`; max 10 files, 10 MiB, `PDF/JPG/PNG/WebP`).
   - Provide pure validation & version-diff helpers (`checkHealthAnswers`, `diffHealthVersions`) tested directly in `@repo/schema`.
2. **Camp configuration & versioning (`apps/api/src/modules/health/`).**
   - Tables (RLS per Organisation): `health_record_forms` (one per Camp, holding `completeByDaysBeforeStart` integer nullable default `14`, draft definition JSON) and `health_record_form_versions` (immutable published versions, `version` int, definition JSON, `publishedAt`, `publishedBy`).
   - Preset seeded lazily on first access for a Camp with Domino's defaults (all standard fields `optional`, medications `optional`, attachments `optional`).
   - Expose `healthRecord` in `SWITCHABLE_MODULES` in Camp settings UI. When an admin switches `healthRecord` ON for a Camp, automatically turn the registration form's `healthNote` standard field OFF in the Camp's draft (if currently on). If the currently published registration form still collects `healthNote`, display a persistent amber banner on both `Tábory -> Formulář` and `Tábory -> Zdravotní list` (_"Zdravotní poznámka v přihlášce byla v konceptu vypnuta - zveřejněte novou verzi formuláře, aby se přestala zobrazovat rodičům."_) without silently auto-publishing an unrelated form draft.
   - Endpoints (`Camp settings read` to view, `Camp settings write` to edit/publish): `GET /camps/:campId/health-form`, `PUT /camps/:campId/health-form/draft`, `POST /camps/:campId/health-form/publish`.
   - Publishing after at least one Guardian has started or completed a Health record returns an impact count (`inProgressCount`, `filledCount`) so the UI warns the admin before confirming publish (explicitly stating that already-`Filled` records stay `Filled` on their completed version).
3. **Admin UI (`Tábory -> Zdravotní list` tab).**
   - Configure each standard field (`off` / `optional` / `required`), toggle Medications and Attachments sections, add/reorder custom questions (all health data, no surcharges), set `"Doporučený termín vyplnění (N dní před začátkem turnusu)"` with clear explanation of the automatic `Turnus.startDate 00:00` Guardian lock, preview as a Guardian, and publish with impact warning.

## Acceptance criteria

- [x] Pure unit tests in `@repo/schema` cover `HEALTH_FIELD_CATALOGUE`, medication item validation (non-empty `name` and `dosage`, max 20), and version diffing.
- [x] Publishing creates immutable version 1; editing and publishing creates version 2 leaving version 1 intact; `completeByDaysBeforeStart` persists cleanly.
- [x] Switching `healthRecord` ON updates the Camp's registration form draft to turn `healthNote` off by default without breaking existing published registration versions.
- [x] `Camp settings read` views config but gets 403 on draft/publish; `none` gets 403 on all endpoints; cross-Organisation access returns 403/404.
- [x] Every draft publish and module switch is audited.

## Notes

- Spec sections: Health record and Camp health log; Form engine.
- Port from Domino: `packages/schema/src/participant-health.ts` (field list, insurer codes, medication shape).
- Remember: keep the registration form engine flat; Medications and Attachments are Health-record-specific configurable sections.

## Comments

- Shipped `@repo/schema/health` (`HEALTH_FIELD_CATALOGUE`, `healthMedicationsSchema`, `healthFormDefinitionSchema`, `checkHealthAnswers`, `diffHealthVersions`, and endpoints), `health_record_forms` + immutable `health_record_form_versions` tables with RLS and `REVOKE UPDATE, DELETE, TRUNCATE` for `campie_app`, `CampHealthModule` API endpoints, automatic `healthNote` draft disable when enabling `healthRecord`, and the `Tábory -> Zdravotní list` builder + preview UI with persistent amber banner on both `Formulář` and `Zdravotní list`.
- Notable deferral: `HealthFormRepository.getPublishImpact()` returns `{ inProgressCount: 0, filledCount: 0 }` until Participant `health_records` rows arrive in Issue #104; replacing the stub with real DB counts and testing non-zero impact warnings is tracked directly in `docs/issues/104-health-record-guardian-portal-and-lock.md`.
- Review fixes: paired `insurer: 'other'` with `insurerOther` across schema validation, `checkHealthAnswers`, builder UI, and preview; removed dead duplicate surcharge check; eliminated API-data state copying in `useHealthFormBuilder` and switched mutation invalidation to `onSettled`; avoided no-op draft PUT/audit entries on unchanged saves/publishes; clarified immediate effect of `completeByDaysBeforeStart` in Czech hint; added `lockDraft` in `RegistrationFormService.disableHealthNoteInDraft`; exempted `health_record_form*` config actions from the health-read audit filter.
