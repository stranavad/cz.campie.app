# 108 - Free-form Turnus messages and per-Organisation bulk mail throttling

Status: done
Stage: 2
Episode: E11 Documents
Blocked by: 16, 42, 68, 104
Stories: 160

## What to build

Implement admin free-form Turnus messaging to Guardians with persisted send history, audience filtering, undeliverable warnings, and a per-Organisation outbound bulk mail throttle covering both reminders and free-form messages:

1. **Per-Organisation bulk mail throttling (`apps/api/src/core/jobs/`, `apps/api/src/core/emails/`).**
   - Close the spec's Emails section requirement across all bulk notification jobs (payment reminders, open-items reminders, and free-form Turnus messages): add a per-Organisation hourly/daily send cap checked before enqueueing AND outbound notification job pacing in BullMQ (BullMQ worker `limiter` or staggered `delayMs`, NOT IP-based `RateLimiter.admit`) so bulk camp mail never triggers Resend rate-limit errors or degrades shared reputation.
   - Always enqueue **1 job per single recipient email** so Resend's single-recipient bounce/complaint webhook (`ResendMailSender.readNotification`) keeps working; `EmailService.send()` already skips `undeliverable_emails`.
2. **Free-form Turnus message API (`apps/api/src/modules/emails/turnus-message/`).**
   - Table `turnus_messages` (RLS): `id`, `organisation_id`, `turnus_id`, `sent_by_admin_id`, `audience_filter` (JSON describing filter used), `subject`, `body`, `recipient_count`, `skipped_undeliverable_count`, `sent_at`.
   - Audience filters (Registered Participants of the Selected Turnus only):
     - Status filter: `'all' | 'unpaid' | 'overdue' | 'unsigned_consents' | 'missing_documents' | 'unfinished_health_record'`
     - Optional narrowing filters: `boardingPlaceId` (when Camp uses transport) and `oddilId` (wired cleanly once E12 ships).
   - **Recipient resolution**: All Guardian rows in `registration_guardians` (`email`, `phone`, `position`) of matching Registrations, **strictly excluding `access emails`**, **deduplicated by lowercased email** within one send (no per-Registration placeholders).
   - **Preview (`POST /turnusy/:turnusId/messages/preview`, `Registrations: write`)**: Returns `recipientCount`, and an explicit `undeliverableParticipants` list (`participantId`, `participantName`, `guardianNames`, `guardianPhones`) for every matching Participant whose Guardians have **no** deliverable email address so the UI warns _"N rodin zprávu nedostane - zavolejte jim"_.
   - **Test send (`POST /turnusy/:turnusId/messages/test`, `Registrations: write`)**: Sends one preview copy to the logged-in admin's own email (rate-limited).
   - **Send (`POST /turnusy/:turnusId/messages`, `Registrations: write`)**: Validates `subject` (1-200 chars) and plain-text `body` (1-20,000 chars, paragraphs preserved, no HTML/attachments), stores `turnus_messages`, enqueues 1 `'notification'` job per unique deliverable Guardian email (using Camp display name + reply-to), and writes an audit entry (`turnus_message.send`).
   - **History (`GET /turnusy/:turnusId/messages`, `Registrations: read`)**: Lists sent messages for the Selected Turnus newest-first.
3. **Admin UI (`Zprávy` under the Turnus sidebar group).**
   - Compose screen with audience filter pills, optional boarding-place selector, live recipient count + prominent undeliverable-families callout with phone numbers, test-send button, confirm before sending, and sent-messages history list below.

## Acceptance criteria

- [x] Preview and send target only Registered Participants matching the chosen filter (including boarding place), exclude Cancelled Participants, exclude `access emails`, and deduplicate by Guardian email when one Guardian has two Registrations in the Turnus.
- [x] Undeliverable Guardian emails are skipped on send, counted in `skipped_undeliverable_count`, and returned with Participant names and Guardian phones in preview.
- [x] Suspended Organisation sends zero emails; per-Organisation throttle rejects excessive bursts with 429; every job sends to exactly 1 `to` address.
- [x] `Registrations: read` can view sent message history and receives 403 on preview/test/send; `none` gets 403 everywhere; tenant isolation verified; `turnus_message.send` audited.

## Notes

- Spec sections: Emails.
- Port from Domino (queueing & plain-text email layout only; Campie is Turnus-scoped, logged in PostgreSQL, and uses Camp branding/reply-to): `apps/api/emails/crm-message.tsx`, `apps/api/src/crm/services/crm-email-process.service.ts`.
- Codebase seams: `apps/api/src/modules/registrations/payment-reminder/`, `apps/api/src/modules/registrations/open-items-reminder/`, `apps/api/src/core/emails/email.service.ts`.

## Comments

### 2026-12-16 - Shipped

- Added per-Organisation outbound bulk mail throttling (`BulkMailThrottle` in `apps/api/src/core/emails/bulk-mail-throttle.ts`) enforcing atomic Redis hourly/daily recipient caps (by `Clock`, released on unit-of-work rollback) shared across payment reminders, open-items reminders, and free-form Turnus messages, plus a dedicated `bulk-mail` BullMQ queue with global worker pacing (`limiter: { max: 1, duration: paceMs }`) and per-Organisation staggered `delayMs` in `JobQueue` so one Organisation's send interleaves fairly with others.
- Added migration `20261216055934_turnus-messages` (`turnus_messages` table with RLS, composite FK to `turnusy`, and non-negative count check), `TurnusMessageRepository`, pure audience resolver `resolveTurnusMessageAudience()` and contracts in `@repo/schema/emails`, and `TurnusMessageService`/`TurnusMessageController` (`GET /turnusy/:turnusId/messages`, `POST .../preview`, `POST .../test`, `POST .../`), plain-text `turnusMessageEmail` layout, `emails.send-turnus-message` (ids-only payload on `bulk-mail` queue), `emails.send-test-turnus-message` (encrypted draft), and `turnus_message.send` audit action/fields.
- Built admin `Zprávy` workspace (`/platform/zpravy`) under the Turnus sidebar group with audience filter pills, boarding-place selector, live recipient count and undeliverable-families callout with Guardian phone links, test-send action, confirmation dialog, and newest-first sent history.
- Review fixes: rejected sends with zero deliverable recipients (`409 turnus_message_no_recipients`) even when undeliverable addresses matched instead of persisting 0-recipient history/audit rows; refused suspended Organisations early (`403 organisation_suspended`) on send and test-send without storing history/audit or consuming quota while keeping `EmailService` suspension skips for already-queued jobs; tuned default bulk mail caps and pacing (`1000/h`, `3000/d`, `1000 ms`) to leave headroom under Resend limits and support large Turnusy; added per-Organisation staggered `delayMs` in `JobQueue` for fair multi-Organisation interleaving; resolved `boardingPlaceLabel` server-side on history responses (fixing raw option ids for read-only admins and removing the redundant preview query on page load) and removed hardcoded Czech `Vlastní doprava` from API responses; expanded integration tests to cover all-undeliverable 409, pre- and post-suspension behaviour, staggered queue delays, read-only history labels, and shared open-items/payment reminder throttling with single-recipient assertions.
