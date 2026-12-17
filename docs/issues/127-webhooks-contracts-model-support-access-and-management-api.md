# 127 - Webhooks: versioned event schemas, data model, support access and management API

Status: done
Stage: 1b
Episode: E20 Webhooks
Blocked by: 10, 14, 19, 23, 63, 99, 124
Stories: 215, 217, 219, 220

## What to build

Build the shared contracts, database schema, scoped Support access extension, and Owner/support management API for Organisation-scoped outbound **Webhooks** (ADR-0007):

1. **Versioned Webhook contracts and pure preview helpers (`packages/schema/src/webhooks/`).**
   - Define canonical constants:
     - `WEBHOOK_EVENT_TYPES` (15 operational events + `'webhook.test'`):
       - Registrations & Participants: `'registration.created'`, `'registration.moved'`, `'participant.cancelled'`, `'registration.erased'`
       - Payments & Invoice requests: `'payment.recorded'`, `'invoice_request.created'`, `'invoice_request.updated'`, `'invoice_request.invoiced'`
       - Consents: `'consent.signed'`, `'consent.withdrawn'`
       - Documents: `'document.uploaded'`, `'document.reviewed'`
       - Health record: `'health_record.completed'`, `'health_record.reopened'`
       - Camp letters: `'camp_letter.submitted'`
       - Test ping: `'webhook.test'` (not subscribable in `events[]`; used by the Test webhook action)
     - `WEBHOOK_PAYLOAD_LEVELS = ['minimal', 'standard', 'full'] as const`
     - `WEBHOOK_DELIVERY_STATUSES = ['pending', 'retrying', 'delivered', 'failed', 'cancelled'] as const`
     - `MAX_WEBHOOKS_PER_ORGANISATION = 10`
     - `MAX_WEBHOOK_CUSTOM_HEADERS = 3`
   - Pure validators (tested directly):
     - `validateWebhookUrl(raw)`: strictly requires `https:` protocol, non-empty public DNS hostname (rejects `localhost`, `*.localhost`, `.local`, `.internal`, raw IPv4 and IPv6 literals), port omitted or explicitly `443` (rejects all other ports), no embedded credentials (`user:pass@`), max length 2048. No `http://localhost` exception in any environment.
     - `validateWebhookCustomHeaders(headers)`: max 3 entries, valid RFC 7230 header names, case-insensitive blocklist rejecting `host`, `content-type`, `content-length`, `transfer-encoding`, `connection`, `accept-encoding`, `user-agent`, `cookie`, `x-forwarded-*`, `x-edge-secret`, `x-proxy-secret`, `webhook-*`, and `x-campie-*`; no duplicate header names (case-insensitive) and no CR/LF characters.
   - Versioned `v1` webhook envelope and event payload schemas (`packages/schema/src/webhooks/events/`):
     - Envelope: `{ apiVersion: 'v1', eventId, eventType, occurredAt, payloadLevel, organisation: { id, name, subdomain }, camp: { id, name, slug } | null, actor: { kind: 'guardian' | 'api' | 'gateway' | 'admin' | 'system', source?: 'public' | 'api' | 'admin' }, data }`.
     - Typed Zod schemas per event and per `payloadLevel` (`minimal`, `standard`, `full`) plus optional `downloadUrl` / `downloadUrlExpiresAt` file descriptors (present only when `includeDownloadUrls: true` and permitted by `payloadLevel`).
     - Pure preview generators:
       - `buildWebhookSamplePayload(eventType, payloadLevel, includeDownloadUrls)`: returns a deterministic, Zod-validated JSON sample using obviously fake Czech camp data (never real personal data).
       - `generateWebhookTypeScriptTypes(eventTypes, payloadLevel, includeDownloadUrls)`: emits clean, copy-ready TypeScript interfaces/union types matching the selected events, payload level, and download-URL toggle.
   - Management `defineEndpoint` contracts (`packages/schema/src/organisations/webhooks/`):
     - `GET /organisation/webhooks` - list Webhooks with metadata (`id`, `name`, `url`, `enabled`, `campIds`, `events`, `payloadLevel`, `includeDownloadUrls`, `customHeaderNames`, `secretPrefix`, `previousSecretExpiresAt`, `consecutiveFailures`, `autoPausedAt`, `lastDelivery`, `createdAt`, `updatedAt`; never returns secrets or custom header values).
     - `POST /organisation/webhooks` - create Webhook; requires `acknowledgeExternalTransfer: true` whenever `payloadLevel === 'full'` or `includeDownloadUrls === true`; returns `{ webhook, secret }` with the plaintext `whsec_...` signing secret **once**.
     - `PATCH /organisation/webhooks/:webhookId` - update `name`, `url`, `enabled` (re-enabling resets `consecutiveFailures = 0` and `autoPausedAt = null`), `campIds`, `events`, `payloadLevel`, `includeDownloadUrls`, and optional `customHeaders` (replace/clear without revealing existing values); requires `acknowledgeExternalTransfer: true` when enabling `full` or `includeDownloadUrls` (if not already enabled).
     - `DELETE /organisation/webhooks/:webhookId` - delete Webhook (cancels any pending/retrying deliveries cleanly).
     - `POST /organisation/webhooks/:webhookId/rotate-secret` - rotates the signing secret, moves the current secret into `previous_secret_encrypted` with `previous_secret_expires_at = now + 24h`, returns the new `whsec_...` secret **once**.
     - `POST /organisation/webhooks/:webhookId/revoke-previous-secret` - clears `previous_secret_encrypted` and `previous_secret_expires_at` immediately.
     - `GET /organisation/webhooks/:webhookId/deliveries` - paginated 14-day metadata-only Delivery log (query filters: `status?`, `eventType?`, `limit?`, `cursor?`).

2. **Database schema and migration (`apps/api/src/db/organisations/`).**
   - `webhooks` table (RLS `organisationPolicy()`):
     - `id` (UUIDv7), `organisation_id` (FK -> `organisations`, cascade), `name` (text, 1..100), `url` (text), `enabled` (boolean default `true`), `camp_ids` (`uuid[]` nullable - `null` means all Camps), `events` (`text[]`, non-empty check), `payload_level` (enum/text `'minimal' | 'standard' | 'full'`, default `'standard'`), `include_download_urls` (boolean default `false`), `secret_prefix` (text, short non-secret prefix e.g. first 12 chars of `whsec_...`), `secret_encrypted` (`encrypted()` not null), `previous_secret_encrypted` (`encrypted()` nullable), `previous_secret_expires_at` (timestamptz nullable), `custom_headers_encrypted` (`encrypted()` nullable), `custom_header_names` (`text[]` not null default `'{}'`), `consecutive_failures` (integer not null default 0), `auto_paused_at` (timestamptz nullable), `created_at`, `updated_at`, `created_by_admin_id` (FK -> `admins`, set null).
   - `webhook_deliveries` table (RLS `organisationPolicy()`, metadata only - never stores PII payloads or secrets):
     - `id` (UUIDv7), `organisation_id` (FK -> `organisations`, cascade), `webhook_id` (FK -> `webhooks`, cascade), `event_id` (UUIDv7), `event_type` (text), `actor_kind` (text), `actor_source` (text nullable), `camp_id` (uuid nullable), `target_type` (text), `target_id` (uuid), `payload_level` (text), `included_download_urls` (boolean not null), `status` (text), `attempts` (integer not null default 0), `http_status` (integer nullable), `latency_ms` (integer nullable), `error_code` (text nullable), `response_snippet` (text nullable, max 1024 chars), `next_retry_at` (timestamptz nullable), `completed_at` (timestamptz nullable), `created_at` (timestamptz not null).
     - Indexes on `(organisation_id, webhook_id, created_at desc)`, `(organisation_id, target_type, target_id)` (for fast Erasure cancellation), and `(created_at)` (for 14-day retention sweep).
   - Extend `support_grants` (`apps/api/src/db/organisations/support-grants.ts`) with `allow_webhooks` (`boolean` not null default `false`), plus update the `support_grants_areas_non_empty` check constraint if an Owner wants a Webhooks-only support grant (`cardinality(areas) > 0 OR allow_webhooks = true`).

3. **Scoped Support access and guard integration (`apps/api/src/core/access/`, `apps/api/src/modules/organisations/support-access/`).**
   - Expose `allowWebhooks` on `support_grants` create/list contracts, repository, service, and `RequestScope` (`member.support.allowWebhooks`).
   - Add an access requirement for Webhook routes (e.g. `@Requires('webhooks:read')` / `@Requires('webhooks:write')` or dedicated helper matching existing `@Requires` patterns):
     - **Owners**: full read + write.
     - **Non-Owner Organisation members**: always `403 permission_denied`.
     - **Platform operator under an active Support grant**:
       - `allowWebhooks === false` -> `403 permission_denied`.
       - `allowWebhooks === true && allowWrites === false` -> read routes allowed (`GET /organisation/webhooks`, `GET /organisation/webhooks/:id/deliveries`), all write routes `403`.
       - `allowWebhooks === true && allowWrites === true` -> read + write routes allowed, **except** creating or updating a Webhook with `payloadLevel: 'full'` is refused (`403 health_permission_required`) unless `grant.areas` also includes `'health'`.
   - Management endpoints remain accessible while an Organisation is `pending` or `suspended` (matching API keys in Issue 124); delivery execution itself requires `approved` (Issue 128).

4. **Owner/support Webhook management service, Owner alert email and Audit log (`apps/api/src/modules/organisations/webhooks/`).**
   - Follow ADR-0004 (`Controller -> Service -> Repository -> Database`) and ADR-0005 (`@Endpoint(...)`).
   - Validate that any `campIds` belong to the current Organisation (reject unknown/other-Organisation Camp IDs with `400`).
   - Enforce `MAX_WEBHOOKS_PER_ORGANISATION = 10` (`409 webhook_limit_reached`).
   - Generate signing secrets (`whsec_` + 32 cryptographically random bytes base64), encrypt `secret_encrypted`, `previous_secret_encrypted`, and `custom_headers_encrypted` via `EncryptionService.cipher()` with the Organisation's data key.
   - Whenever a Webhook is created with `payloadLevel === 'full'` or `includeDownloadUrls === true`, or updated from `false`/non-`full` to enable either flag, enqueue a platform-transactional alert email to all Organisation Owners (`webhook_sensitive_enabled`, Czech React template in `apps/api/src/core/mail/`) naming the actor, Webhook name, target host, enabled flags, and stating explicitly that once a Webhook is sent, the data leaves Campie's protection.
   - Record Audit entries inside the same `UnitOfWork`: `webhook.create`, `webhook.update`, `webhook.delete`, `webhook.secret_rotate`, `webhook.previous_secret_revoke` - never logging signing secrets or custom header values (only `encryptedFields` and safe metadata).

## Acceptance criteria

- [x] Pure unit tests verify `validateWebhookUrl` (accepts `https://example.com/hook` and `:443`; rejects `http://`, `localhost`, `*.localhost`, raw IPv4/IPv6, custom ports like `:8443`, credentials), `validateWebhookCustomHeaders` (max 3, reserved blocklist, CRLF rejection), and `buildWebhookSamplePayload` / `generateWebhookTypeScriptTypes` across all 15 events, 3 payload levels, and `includeDownloadUrls` true/false (every sample passes its Zod schema).
- [x] Real-Postgres RLS integration tests verify full Webhook CRUD, cap of 10 per Organisation, Camp ID ownership validation, one-time `whsec_...` reveal (never returned in `GET`), ciphertext encryption at rest in `webhooks` table, 24-hour secret rotation + immediate previous-secret revocation, and write-only custom headers (names returned, values never returned).
- [x] Permissions and Support access: non-Owner members receive `403`; Platform operator with `allowWebhooks: false` receives `403`; with `allowWebhooks: true, allowWrites: false` can `GET` list and deliveries but gets `403` on mutations; with `allowWebhooks: true, allowWrites: true` without `health` can manage `minimal`/`standard` Webhooks but receives `403` when attempting `payloadLevel: 'full'`; with `health` + `allowWebhooks` + `allowWrites` succeeds and is audited as `operator`.
- [x] Enabling `payloadLevel: 'full'` or `includeDownloadUrls: true` fails with `400` unless `acknowledgeExternalTransfer: true`, and sends the Czech Owner alert email (captured by `FakeMailSender`) to every Owner of the Organisation.
- [x] Tenant isolation: Organisation A cannot list, read, update, rotate, revoke, delete, or view deliveries of Organisation B's Webhooks (including by guessed UUIDs or Camp IDs).
- [x] Audit entries exist for create, update, delete, secret rotation, and previous-secret revocation, and never contain plaintext secrets, hashes, or custom header values.

## Notes

- Spec sections: Outbound webhooks; Identity, permissions and audit; Encryption.
- ADR: `docs/adr/0007-outbound-webhooks.md`, `docs/adr/0004-backend-layering-controller-service-repository.md`, `docs/adr/0005-shared-endpoint-contracts-shape-responses.md`.
- Glossary: **Webhook** in `CONTEXT.md`.

## Review step

Run after completing this issue and before starting Issue 128:

- [x] **Checks pass**: `pnpm check-types`, `pnpm lint`, `pnpm test`, `pnpm build`, and `pnpm format:check` all pass with zero warnings.
- [x] **Architecture & layering check**: verify strict `Controller -> Service -> Repository` boundaries (ADR-0004), zero DTO classes / zero `any`, all endpoints declared in `packages/schema` with `@Endpoint(...)` (ADR-0005), and `webhooks` + `webhook_deliveries` tables covered by PostgreSQL RLS `organisationPolicy()`.
- [x] **Security & privacy check**: confirm secrets and custom header values are encrypted with `EncryptionService`, never appear in `GET` responses, audit entries, or logs; confirm `http://localhost`, raw IPs, and non-443 ports are rejected; confirm Support grant without `health` cannot enable `payloadLevel: 'full'`.
- [x] **Migration & spec check**: inspect the generated Drizzle migration SQL for safe DDL and RLS policies, and verify all acceptance criteria above are backed by passing tests.
- [x] **Code review**: run `/code-review` (Standards + Spec) against this issue's diff and resolve any findings before moving to Issue 128.

## Comments

- Implemented `@repo/schema/webhooks` (event constants, pure URL/custom-header validators, versioned v1 envelope/event schemas across `minimal`/`standard`/`full`, deterministic sample payloads and TypeScript type generator) and management contracts in `@repo/schema/organisations`.
- Added RLS-protected `webhooks` and `webhook_deliveries` tables (composite FK `webhook_deliveries_webhooks_fkey`), `support_grants.allow_webhooks`, scoped `@Requires('webhooks', 'read' | 'write')` access rules, encrypted signing secrets / write-only custom headers, Owner sensitive-transfer alert email job (IDs-only Redis payload), and full audit trail.
- Two-axis code review findings resolved: switched `webhook_deliveries` to composite FK `(organisation_id, webhook_id) -> webhooks(organisation_id, id)`, interpolated `brand.productName` in the alert email, enforced `health_permission_required` on `rotateSecret`/`revokePreviousSecret` for `full` Webhooks, enforced `409 webhook_previous_secret_absent`, preserved `includeDownloadUrls` independence on `minimal`, fixed `(created_at, id)` tuple keyset pagination and repository entity returns, tightened ASCII header value and RFC 3986 URL validation, and added `suspended` Organisation and pending-delivery deletion tests.
