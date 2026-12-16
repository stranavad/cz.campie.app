# 107 - Generated documents: Potvrzení o přihlášení and admin Potvrzení o účasti

Status: done
Stage: 2
Episode: E11 Documents
Blocked by: 38, 81, 82, 106
Stories: 155, 158, 159

## What to build

Implement the pure per-Participant share calculator and the two distinct confirmation PDFs (_Potvrzení o přihlášení a platbě_ and admin-issued _Potvrzení o účasti_) with full Invoice-request awareness and Turnus bulk issuance:

1. **Pure per-Participant confirmation share calculator (`@repo/schema/pricing` or `@repo/schema/registrations`).**
   - Formula: for each Registered (non-Cancelled) Participant in a Registration, take that Participant's own price lines, then split Registration-level discounts (Discount code), Price adjustments, and any Invoice-request company share evenly across the Registered Participants (deterministic integer CZK rounding, floor at 0 Kč).
   - **Explicit invariant**: The shares of Registered Participants sum to `max(0, sum(registeredParticipantsOwnPriceLines) + registrationLevelDiscounts + registrationLevelAdjustments - companyInvoicedShare)`. Cancelled siblings' price lines remain on the Registration ledger for accounting/storno and are deliberately excluded from active Participants' confirmation shares.
   - Tested directly in `@repo/schema` (single child, siblings with unequal paid extras, percentage/fixed Discount code, Price adjustments, partial Invoice request, 100% Invoice request -> 0 Kč, Cancelled sibling excluded).
2. _**Potvrzení o přihlášení (a platbě)**_ (self-service Guardian PDF, configurable per Camp):
   - Add per-Camp column `guardian_registration_confirmation_enabled` (`boolean not null default true`) on `camps`, active in behaviour only when `camp.modules.includes('generatedDocuments') && camp.guardianRegistrationConfirmationEnabled`, clearly explained in Camp settings (_"Rodič si stáhne sám po zaplacení např. pro příspěvek zaměstnavatele před táborem. Potvrzení o skutečné účasti vystavujete ručně u jednotlivých dětí."_).
   - Rendered asynchronously through issue 106's `generated_pdf_jobs` pipeline (never synchronously on an HTTP request).
   - Uses one **honest registration + payment wording** regardless of date (never falsely claiming full attendance): states that the Participant is registered for the Turnus on `{startDate} - {endDate}` and that the stated Guardian share was paid in full; carries Organisation legal identity (`legalName`, `ico`, `address`, `statutoryRepresentative`) and Camp branding; date line phrased `"Vystaveno dne {date}"` (no Czech declension).
   - **Unlock trigger & Invoice request rule**: Unlocks for a Guardian as soon as the **Guardian's own share is paid in full** (without waiting for the employer to pay an invoiced share). Prints only the Guardian's own paid share per Participant (adding a clear note when part of the price was invoiced to a company). Hidden/403 in portal for Cancelled Participants, when the Camp toggle is off, or when the Guardian's own share is `0 Kč` (100% invoiced to a company - portal shows a quiet info line pointing to the company invoice instead).
3. _**Potvrzení o účasti**_ (admin-issued per Participant or in bulk, with freely editable overrides):
   - Table `attendance_confirmations` (RLS, 1:1 per `participant_id`): `id`, `organisation_id`, `participant_id` (unique), `from_date` (`date`), `to_date` (`date`), `amount_czk` (integer nullable - `null` omits amount line, e.g. 100% company invoice), `note` (text nullable), `issued_at`, `issued_by_admin_id`, `updated_at`.
   - **Single-Participant issue/edit (`PUT /participants/:participantId/attendance-confirmation`, `Registrations: write`)**: Pre-fills `fromDate = turnus.startDate`, `toDate = turnus.endDate`, `amountCzk = calculatedGuardianShare` (with an inline amber callout whenever the Registration has an Invoice request showing company vs Guardian split), but allows the admin to **freely override dates, amount (or omit amount), and note** even when they differ from defaults. Deleting/revoking (`DELETE`) hides it from the Guardian again. Audited targeting `targetType: 'participant', targetId: participantId` (`attendance_confirmation.upsert` / `delete`, never storing plaintext `note` in unencrypted audit diffs) so `erase_registration_protected()` scrubs all entries cleanly.
   - **Bulk issuance for a Turnus (`POST /turnusy/:turnusId/attendance-confirmations/bulk`, `Registrations: write`)**: Pre-selects active Registered Participants with full Turnus dates and calculated Guardian shares; admin can uncheck exceptions (e.g. kids who left early) and issue the rest in one click.
   - Once issued, both admin (`Registrations: read`) and Guardian (in the portal's _"Potvrzení pro pojišťovnu a zaměstnavatele (FKSP)"_ section) can download the PDF asynchronously via `generated_pdf_jobs`. Add **`attendance_confirmation`** to `EMAIL_TYPES` (Camp-editable subject/text + switch) for the admin's optional 1-click _"Poslat rodičům e-mailem"_ action (enqueues a job that renders and attaches the PDF to both Guardians).
   - Add `attendance_confirmations` to `ErasureRepository.erase()`.

## Acceptance criteria

- [x] Pure unit tests in `@repo/schema` verify all per-Participant share calculations (siblings, extras, discounts, adjustments, partial and 100% Invoice requests, Cancelled exclusion).
- [x] Guardian can download _Potvrzení o přihlášení_ as soon as the Guardian's own share is paid (even if company share is still unpaid), and gets 403 when unpaid, when 100% is invoiced to a company, when Participant is Cancelled, or when Camp switched `guardianRegistrationConfirmationEnabled` off.
- [x] Admin with `Registrations: write` can issue _Potvrzení o účasti_ with custom date range (e.g. 1 week), custom amount or omitted amount (100% invoice case), and custom note; Guardian can then download it in the portal; editing updates the generated PDF immediately.
- [x] Bulk issuance creates _Potvrzení o účasti_ for every selected Registered Participant in one call (skipping Cancelled and unselected ones) and writes an audit entry.
- [x] `Registrations: read` can download both PDFs (via `generated_pdf_jobs`) but gets 403 on issuing/editing/bulk/emailing; tenant and family isolation verified; `Erasure` deletes `attendance_confirmations` and scrubs all `attendance_confirmation.*` audit entries.

## Notes

- Spec sections: Generated documents and printouts; Invoice requests; Pricing.
- Port from Domino (layout inspiration only; wording and share calculation follow Campie's spec): `packages/printouts/src/printouts/PotvrzeniUcasti.tsx`.

## Comments

### 2026-12-16 - Shipped

- Added pure `confirmationSharesOf()` calculator in `@repo/schema/pricing` with unit tests covering single child, unequal Paid extras, percentage/fixed Discount codes, Price adjustments, partial and 100% Invoice requests, negative-deficit redistribution, and Cancelled sibling exclusion.
- Added migration `20261216050127_attendance-confirmations-and-registration-confirmation-toggle` (`attendance_confirmations` table with RLS, composite FK and date/amount CHECK constraints; `camps.guardian_registration_confirmation_enabled` boolean default true; `email_type` value `attendance_confirmation`), `AttendanceConfirmationRepository`, and `ErasureRepository.erase()` cleanup.
- Implemented `ConfirmationService`, `AdminConfirmationsController`, `GuardianConfirmationsController`, `RegistrationConfirmationDocument`, `AttendanceConfirmationDocument`, and `SendAttendanceConfirmationHandler` (`documents.send-attendance-confirmation` BullMQ job sending per-guardian PDF attachments via `CampEmailService`). Extended `DocumentLayout` letterhead with `statutoryRepresentative` and `EmailService` with in-memory `rawAttachments`.
- Built Camp settings toggle under `generatedDocuments`, admin per-Participant confirmation section (issue/edit/download/email/revoke with invoice & unpaid callouts), Turnus bulk issuance panel, and Guardian portal _"Potvrzení pro pojišťovnu a zaměstnavatele (FKSP)"_ card.
- Review fixes: prevented bulk issuance from silently overwriting hand-edited confirmations (server skips existing rows unless explicit `overwrite: true`, UI disables already-issued rows and keys the panel by `turnusId`), prevented bulk issuance from certifying paid amounts on unpaid Registrations (added batched `guardianPaidInFull` to Turnus overview, bulk emits `amountCzk: null` when unpaid, UI defaults selection to paid unissued rows and shows unpaid warnings in both bulk and single-participant dialogs), re-checked `generatedDocuments` and `guardianRegistrationConfirmationEnabled` inside `renderRegistrationConfirmation` for queued guardian jobs, removed non-null assertion in `listForTurnus`, added try/catch error handling on revoke/bulk mutations, and expanded integration tests for unpaid bulk issuance, overwrite protection, toggle race, and read-only support access.
