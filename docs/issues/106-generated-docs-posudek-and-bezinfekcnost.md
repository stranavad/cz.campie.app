# 106 - Generated documents: async PDF job pipeline, Posudek and Bezinfekčnost

Status: done
Stage: 2
Episode: E11 Documents
Blocked by: 15, 56, 57, 99, 122
Stories: 156, 157, 158, 159

## What to build

Build the shared short-lived asynchronous PDF job pipeline (so every on-demand generated document and Stage 3 Printout follows the API rule that `DocumentService` renders from a background job, never from an HTTP request), expose the `generatedDocuments` Camp module, build the React -> Gotenberg templates for pre-filled _Posudek o zdravotní způsobilosti_ and _Prohlášení o bezinfekčnosti_, and integrate them directly into E8 Document requirements with smart _Bezinfekčnost_ timing:

0. **Shared short-lived async PDF job pipeline (`apps/api/src/modules/documents/pdf-jobs/`).**
   - Table `generated_pdf_jobs` (RLS): `id` (UUIDv7), `organisation_id`, `kind` (extensible text/enum for E11 generated documents, E15 printouts and E16 Camp letter batches/test sheets), `camp_id` (nullable), `turnus_id` (nullable), `participant_id` (nullable), `params` (JSON), `status` (`'pending' | 'ready' | 'failed' | 'expired'`), `file_id` (FK -> `files` nullable), `requested_by_actor_kind` (`'admin' | 'guardian'`), `requested_by_actor_id` (text), `created_at`, `completed_at`, `expires_at` (`createdAt + 1 hour`).
   - Enqueues BullMQ job -> renders React template via `DocumentService` (`printBackground: true`) -> stores encrypted PDF via `FileService` -> exposes polling + 5-minute signed download link strictly while `now < expires_at` (and only to the requesting admin / Guardian's Registration).
   - `housekeeping.organisation` sweeps expired `generated_pdf_jobs` and deletes their stored files (so files live at most 2 hours on storage, while download access cuts off strictly at 1 hour).
   - Reusable frontend polling helper showing a mobile-safe clickable `"Otevřít PDF"` button once ready (never relying solely on async `window.open()` which mobile browsers popup-block).

1. **Pre-filled _Posudek o zdravotní způsobilosti_ (`apps/api/src/modules/documents/generated/`).**
   - Uses the exact verified statutory wording of **vyhláška č. 106/2001 Sb. ve znění vyhlášky č. 400/2025 Sb.** (matching `apps/web/src/content/kit/documents/posudek.ts`, including the 2026 Poučení changes).
   - **Deliberately carries NO Camp letterhead/logo** (allowed but discouraged by our own kit so the form stays reusable across organisers for 2 years) and fills section 2 purpose generically (_"Účast na zotavovací akci a škole v přírodě"_).
   - Pre-fills available Participant and Guardian fields gracefully (child's full name, `birthDate`, child's address if collected on the registration form, Guardian 1 name in section 5), falling back to clean writable blank lines whenever a Camp's form omits an optional field.
2. **Pre-filled _Prohlášení o bezinfekčnosti_.**
   - Uses the verified wording of **§ 9 odst. 3 zákona č. 258/2000 Sb.** (matching `apps/web/src/content/kit/documents/bezinfekcnost.ts`, removing Domino's hardcoded `"u autobusu"` and omitting rodné číslo).
   - Branded with the Organisation's legal identity and Camp branding (`effectiveBranding(camp, organisation)`).
   - Pre-fills child's full name, `birthDate`, child's address (if collected), Camp/Turnus name and dates; keeps the **signing place, signing date, and signature line strictly blank** (must be signed at most 1 day before departure).
3. **Direct linking to E8 Document requirements & smart _Bezinfekčnost_ timing.**
   - Extend `document_types` (requirements) with:
     - `generatedTemplate`: nullable enum `'posudek' | 'bezinfekcnost'` (when set, auto-sets `health: true` per issue 99!).
     - `submissionMode`: `'anytime' | 'days_before_start' | 'paper_at_checkin'` + optional `openDaysBeforeStart` integer (default for `bezinfekcnost`: `'paper_at_checkin'` or `'days_before_start'` with `2`, preventing Guardians from uploading invalid declarations months early!).
   - **Checklist & reminder rule**: Requirements with `submissionMode === 'paper_at_checkin'` (or `days_before_start` before `Turnus.startDate - openDaysBeforeStart`) are **excluded from `isOpenForGuardians()` before `Turnus.startDate`** so Guardians are not spammed by open-items reminders for documents they cannot upload yet.
   - In the Guardian portal, requirements linked to a generated template display a 1-click **"Stáhnout předvyplněný Posudek / Bezinfekčnost (PDF)"** button right inside the requirement card (for _Posudek_, show a calm 1-line note that an existing _Posudek_ under 2 years old from another camp/school is also valid; for _Bezinfekčnost_ before opening, disable upload and show when it opens or that it is handed in on paper at departure).
   - Offer 1-click starter requirement buttons (`Přidat předvyplněný Posudek`, `Přidat předvyplněnou Bezinfekčnost`) on `Tábory -> Dokumenty` when `generatedDocuments` is on.
   - Also allow standalone on-demand download by Guardians (for their own Registered Participants) and by admins (`Registrations: read` or `Health: read`) from Participant detail and `/platform/zdravotnik` via the shared `generated_pdf_jobs` pipeline.

## Acceptance criteria

- [x] Requesting either PDF creates a `generated_pdf_jobs` job, renders asynchronously through `DocumentService` (never on an HTTP request), stores encrypted ciphertext via `FileService`, blocks downloads past `expires_at` (1h), and sweeps files via housekeeping.
- [x] Fake PDF renderer in tests verifies exact HTML content: statutory wording, pre-filled fields, blank fallback lines when optional address is absent, no Camp logo on _Posudek_, blank date/signature on _Bezinfekčnost_.
- [x] Linking a Document requirement to `'posudek'` or `'bezinfekcnost'` automatically marks `health: true`; `submissionMode: 'days_before_start'` rejects Guardian uploads before `Turnus.startDate - openDaysBeforeStart` and excludes it from `isOpenForGuardians()` before that date; `paper_at_checkin` refuses online uploads and excludes it from pre-camp reminders until `Turnus.startDate`.
- [x] Guardians can only generate documents for their own Registered Participants when `generatedDocuments` is enabled on the Camp (403/404 for Cancelled Participants, other families, other Organisations, or when module is off).
- [x] Admins with `registrations: read` or `health: read` can generate both documents; `none` gets 403.

## Notes

- Spec sections: Generated documents and printouts; Documents.
- Reference legal wording already verified in repo: `apps/web/src/content/kit/documents/posudek.ts` and `apps/web/src/content/kit/documents/bezinfekcnost.ts`.
- Port from Domino (structure only, NOT old 2001 wording): `packages/documents/src/documents/PosudekZdravotniZpusobilosti.tsx`, `packages/documents/src/documents/Bezinfekcnost.tsx`.

## Comments

### 2026-12-16 - Shipped

- Built the shared short-lived async PDF job pipeline (`generated_pdf_jobs` table with RLS in migration `20261216041300_generated-pdf-jobs-and-document-timing`, `GeneratedPdfJobRepository`, `GeneratedPdfJobService`, `GeneratePdfHandler` on BullMQ `documents.generate-pdf`, admin and Guardian polling endpoints, hourly `HousekeepingService` sweep, and reusable mobile-safe `PdfJobButton` / `usePdfJob` polling UI).
- Implemented `PosudekDocument` (exact statutory wording of vyhláška č. 106/2001 Sb. ve znění vyhlášky č. 400/2025 Sb., deliberately skipping `DocumentLayout` so it carries no Camp letterhead/logo and stays reusable for 2 years) and `BezinfekcnostDocument` (§ 9 odst. 3 zákona č. 258/2000 Sb., branded via `effectiveBranding`, blank signing place/date/signature and departure-day phones, no rodné číslo) via `GeneratedDocumentService`, audited under `generated_document.request`.
- Extended `document_types` with `generated_template`, `submission_mode` (`anytime` / `days_before_start` / `paper_at_checkin`) and `open_days_before_start` with DB CHECK constraints, auto-setting `health: true` on template-linked requirements, enforcing upload windows in `GuardianDocumentService`, excluding deferred requirements from `isOpenForGuardians()` and open-items reminders, exposing `generatedDocuments` in Camp modules, and adding starter buttons, Guardian portal requirement/standalone cards, and admin buttons on Participant detail and `/platform/zdravotnik`.
- Review fixes: capped `FileService.link(fileId, notAfter?)` to `job.expiresAt` so signed links issued near the 1-hour mark cannot outlive `expires_at` (verified at 59m -> 61m), closed the Erasure vs in-flight PDF worker race by atomically collecting deleted `generated_pdf_jobs` file ids via `DELETE ... RETURNING file_id` in `ErasureRepository.erase`, keyed `PdfJobButton` by `scopeKey` and `HealthDocumentsSection` by `participant.id` while hiding generate buttons for Cancelled Participants, made `ChecklistInput` timing fields required, removed unasked-for pre-fills (Posudek guardian relation and Bezinfekčnost departure-day phones), dropped duplicate `health: true` service normalization, and typed `GeneratedPdfJobKind` end-to-end.
