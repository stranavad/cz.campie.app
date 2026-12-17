# 129 - Webhooks: 15 domain event emitters, payload assemblers and Erasure handling

Status: done
Stage: 1b
Episode: E20 Webhooks
Blocked by: 38, 44, 45, 54, 58, 66, 82, 105, 117, 128
Stories: 215, 218, 219

## What to build

Wire all 15 operational Campie domain events to the asynchronous Webhook delivery pipeline, implement fresh-from-DB payload assembly across all 3 payload levels (`minimal`, `standard`, `full`) plus optional 15-minute signed download URLs, handle Registration Erasure cleanly, and format Webhook Audit entries for the readable Audit log browser (ADR-0007):

1. **Transactional `WebhookDispatchService` (`apps/api/src/modules/organisations/webhooks/`).**
   - Called inside domain services' existing `UnitOfWork` transactions (no `EventEmitter`, matching Campie's architecture):
     - `dispatch({ eventType, campId, targetType, targetId, actor: { kind, source? }, metadata? })`.
   - Checks that the current Organisation is `approved` (no-op when `pending` or `suspended`), queries enabled `webhooks` matching `eventType` and (`campIds IS NULL` OR `campId = ANY(campIds)`).
   - Generates one shared `eventId` (UUIDv7) for the domain event, inserts one `webhook_deliveries` row per matched Webhook (`status: 'pending'`, capturing the Webhook's current `payloadLevel` and `includeDownloadUrls`), and enqueues `deliverWebhookJob({ deliveryId })` via `UnitOfWork.gatherAfterCommit()` so deliveries are never queued for rolled-back transactions and Redis holds only `{ deliveryId }`.

2. **Wire all 15 operational domain events (firing for all actors: Guardian, API, gateway, admin).**
   - **Registrations & Participants**:
     1. `registration.created` - in `RegistrationService` (public hosted form `actor.kind = 'guardian', source = 'public'`, external `/v1` API `actor.kind = 'api', source = 'api'`, admin manual create `actor.kind = 'admin', source = 'admin'`).
     2. `registration.moved` - in `AdminRegistrationService` when a Registration is moved to another Turnus (`actor.kind = 'admin'`).
     3. `participant.cancelled` - in `CancellationService` when a Participant is Cancelled (including each Participant in Cancel all; `actor.kind = 'admin'`).
     4. `registration.erased` - in `ErasureService` (Owner only, `actor.kind = 'admin'`): **first** cancel all `pending`/`retrying` `webhook_deliveries` targeting that Registration or any of its Participants/Consents/Documents/Health records/Camp letters, **then** dispatch `registration.erased` carrying only tombstone IDs (`registrationId`, `turnusId`, `campId`, `erasedAt` - zero PII).
   - **Payments & Invoice requests**: 5. `payment.recorded` - in `LedgerService` for manual bank payments (`actor.kind = 'admin'`), Correcting payments (`actor.kind = 'admin'`), and Comgate gateway payments (`actor.kind = 'gateway'`). 6. `invoice_request.created` - when submitted on a new Registration (`RegistrationService`) or created later in portal / admin (`InvoiceRequestService`). 7. `invoice_request.updated` - when edited by a Guardian in the portal or by an admin (`InvoiceRequestService`). 8. `invoice_request.invoiced` - when marked `"Vyfakturováno"` or when the first invoice PDF flips state to `"Vyfakturováno"` (`InvoiceRequestService`).
   - **Consents**: 9. `consent.signed` - in `ConsentSignatureService.sign()` (`actor.kind = 'guardian'`). 10. `consent.withdrawn` - in `ConsentSignatureService.withdraw()` (`actor.kind = 'guardian'`).
   - **Documents**: 11. `document.uploaded` - in `GuardianDocumentService` (Guardian upload/re-upload) and `DocumentReviewService` (admin upload on Guardian's behalf). 12. `document.reviewed` - in `DocumentReviewService` when Approved or Returned (`actor.kind = 'admin'`).
   - **Health record**: 13. `health_record.completed` - in `GuardianHealthRecordService` (Guardian marks Filled) and `AdminHealthRecordService` (admin fills or marks paper handover). 14. `health_record.reopened` - in `AdminHealthRecordService` when admin reopens a Filled Health record (`actor.kind = 'admin'`).
   - **Camp letters (_Táborová pošta_)**: 15. `camp_letter.submitted` - in `PortalCampLetterService` and `ShareLinkCampLetterService` (`actor.kind = 'guardian'`).

3. **Fresh-from-DB payload assemblers with strict privacy boundaries (`apps/api/src/modules/organisations/webhooks/assemblers/`).**
   - Implement `WebhookPayloadAssembler` for every event across `minimal`, `standard`, and `full`, always validating the assembled object through its exact Zod schema in `packages/schema/src/webhooks/` before serializing (so undeclared or sensitive fields can never leak, per ADR-0005):
     - **`minimal`**: IDs (`registrationId`, `participantId`, `turnusId`, `campId`, etc.), Camp/Turnus names, dates, counts, money totals/amounts, status enums, `isHealth` / `declinedItemCount` booleans/counts, and direct Campie admin deep-link URL (`https://<MAIN_HOST>/platform/...`). **Zero** Participant/Guardian names, emails, phones, addresses, form answers, encrypted values, or download URLs.
     - **`standard`**: everything in `minimal` plus operational summary fields: Variable symbol, Participant first/last name & birth date, Guardian name/email/phone, price breakdown & payment summary (`amount`, `payer`, `method`, `paymentStatus`, `amountDueNow`), Invoice request company name/IČO/amount/state, Consent title & `declinedItems[]`, Document type name & review status/note, and **non-sensitive** standard & custom form answers on `registration.created`. **Strictly excludes** `rodné číslo`, registration health note, Health record answers/medications, Camp letter body/photo, and any health-flagged file download links.
     - **`full`**: everything in `standard` plus decrypted sensitive data relevant to the event: Participant `rodné číslo` and registration health note (on `registration.*`), full decrypted Health record answers and medications list (on `health_record.*`), and decrypted Camp letter recipient title, body and sender display name (on `camp_letter.submitted`).
   - **Optional short-lived download URLs (`includeDownloadUrls: true`)**:
     - Never inline base64 bytes.
     - On `minimal`: never attach download URLs.
     - On `standard`: freshly mint 15-minute signed download URLs (`https://api.<PLATFORM_DOMAIN>/downloads/{token}`, using `FileService` and recording standard file-download audit metadata) **only** for non-health files (generated Přihláška if ready, signed Consent PDF if ready, non-health Document upload, Invoice PDF).
     - On `full`: also mint 15-minute signed download URLs for health-flagged Document uploads (`document_types.health === true`), Health record medical attachments, and Camp letter back-side photos.
     - Always include file metadata (`fileId`, `fileName`, `mimeType`, `size`) even when `includeDownloadUrls` is `false`.

4. **Readable Audit log formatting (`apps/api/src/core/audit/`, `apps/app/src/locales/cs/audit.json`).**
   - Register Czech readable labels and change formatting for all Webhook audit actions (`webhook.create`, `webhook.update`, `webhook.delete`, `webhook.secret_rotate`, `webhook.previous_secret_revoke`, `webhook.auto_pause`, `webhook.deliver`, `webhook.test`), displaying the Webhook name, event type, HTTP response status code (or error code), and `payloadLevel` / `includedDownloadUrls` badges clearly in the Audit log browser.
   - Verify Registration Erasure scrubbing removes personal identifiers from any target-linked Webhook audit entries while preserving the anonymous audit record (ADR-0002).

## Acceptance criteria

- [x] Real-Postgres RLS integration tests with `FakeWebhookSender` trigger and assert all **15 operational events** end-to-end through the HTTP API seam: `registration.created` (public, `/v1` API, and admin), `registration.moved`, `participant.cancelled`, `registration.erased`, `payment.recorded` (manual, correcting, gateway), `invoice_request.created`, `invoice_request.updated`, `invoice_request.invoiced`, `consent.signed` (including `declinedItems`), `consent.withdrawn`, `document.uploaded`, `document.reviewed` (Approved & Returned), `health_record.completed`, `health_record.reopened`, and `camp_letter.submitted`.
- [x] Privacy isolation test proves that encrypted/sensitive data (`rodné číslo`, registration health note, Health record answers & medications, Camp letter text) is **completely absent** from `minimal` and `standard` payloads, present only on `full`, and that `minimal` contains zero names, emails, or phones.
- [x] `includeDownloadUrls` test proves: `false` emits file metadata without URLs; `true` on `standard` emits 15-minute `api.<PLATFORM_DOMAIN>/downloads/{token}` URLs for non-health files and **never** for health-flagged Document uploads, Health record attachments, or Camp letter photos; `true` on `full` emits valid working 15-minute signed URLs for all relevant files; `minimal` never emits URLs.
- [x] Camp filtering test proves a Webhook scoped to `[campA]` receives events only for Camp A and never for Camp B, while `campIds: null` receives both.
- [x] Erasure test proves erasing a Registration cancels its pending/retrying deliveries, emits tombstone-only `registration.erased` with zero PII, invalidates previously minted download URLs, and keeps scrubbed audit entries intact.
- [x] Tenant isolation: events in Organisation A never trigger or appear in Organisation B's Webhooks, Delivery logs, or Audit logs.
- [x] Readable Audit log test confirms Czech formatting for `webhook.deliver` and `webhook.test` displays the HTTP response status code without leaking secrets or payload PII.

## Notes

- Spec sections: Outbound webhooks; Removing a Registration; Encryption; Files; Identity, permissions and audit.
- ADR: `docs/adr/0007-outbound-webhooks.md`, `docs/adr/0002-erasure-anonymises-and-keeps-ledger.md`, `docs/adr/0005-shared-endpoint-contracts-shape-responses.md`.
- Note on generated PDFs (`registration.created` Přihláška, `consent.signed` signed PDF): since PDF generation runs asynchronously after submission/signing, attach the file metadata/download URL only when the PDF already exists, and omit cleanly (nullable) when still generating so Webhook delivery is never blocked waiting on Gotenberg.

## Review step

Run after completing this issue and before starting Issue 130:

- [x] **Checks pass**: `pnpm check-types`, `pnpm lint`, `pnpm test`, `pnpm build`, and `pnpm format:check` all pass with zero warnings.
- [x] **Privacy & leakage audit**: inspect every assembler for all 15 events to confirm strict Zod parsing before serialization and zero leakage of `rodné číslo`, health note, Health record answers, health-flagged document URLs, or Camp letter content in `minimal` or `standard`.
- [x] **Erasure & GDPR audit**: verify `ErasureService` cancels pending deliveries across all child entities of the erased Registration, emits tombstone-only `registration.erased`, and leaves zero PII in `webhook_deliveries` or scrubbed `audit_entries`.
- [x] **Completeness check**: verify all 15 events emit with the right `actor.kind` / `actor.source` across public, `/v1` API, gateway, and admin paths, and that no Camp health log, Tick, or Vedoucí events were accidentally added.
- [x] **Code review**: run `/code-review` (Standards + Spec) against this issue's diff and resolve any findings before moving to Issue 130.

## Comments

- Implemented `WebhookDispatchService` (transactional approved-org & camp-scoped dispatch with shared UUIDv7 `eventId`, metadata-only `webhook_deliveries` rows with non-PII `registrationId` & `eventMetadata`, IDs-only after-commit BullMQ enqueueing, and `cancelPendingForRegistration`).
- Wired all 15 operational domain events across all domain services (public, `/v1` API, gateway, Guardian portal, share-link, and admin paths) without circular module dependencies.
- Built fresh-from-DB assemblers for all 15 events across `minimal`, `standard`, and `full` with strict Zod validation before serialization, optional 15-minute `FileService.link(..., lifetimeMs)` download URLs (gated off on `minimal`, non-health-only on `standard`, all relevant files on `full`), and zero decryption of Art. 9 Health record ciphertext on `minimal`/`standard`.
- Updated `ErasureService` to cancel pending/retrying deliveries first and emit tombstone-only `registration.erased`; linked `webhook.deliver` audit entries to `registration`/`participant` targets for automatic scrubbing on Erasure and gated `health_record.*` delivery audit rows behind `healthRead`.
- Registered Czech readable audit labels/fields in `@repo/schema/audit` and `apps/app/src/locales/cs/audit.json`.
- Resolved all Standards + Spec review findings: fixed `adminUrl` deep-links to omit internal `/platform` prefix, added registration-scoped `answers`/`sensitiveAnswers` on `registration.created`, prevented decrypting Health record ciphertext on `minimal`/`standard`, guarded Phase 3 against concurrent cancellation/Erasure races, fixed test-delivery redeliver handling, and cleaned up Czech audit labels/glossary terms.
- Verified with `pnpm format:check`, `pnpm check-types`, `pnpm lint`, `pnpm build`, `@repo/schema` (475 tests), `api` unit (117 tests), and real-Postgres RLS integration tests (`webhooks/`, `erasure/`, `audit-log/` - 29 tests).
