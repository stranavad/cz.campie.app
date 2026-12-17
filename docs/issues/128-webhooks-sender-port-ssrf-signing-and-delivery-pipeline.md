# 128 - Webhooks: WebhookSender port, SSRF IP-pinning, signing and BullMQ delivery engine

Status: done
Stage: 1b
Episode: E20 Webhooks
Blocked by: 11, 12, 16, 22, 127
Stories: 216, 217, 218

## What to build

Build the outbound HTTP delivery port with SSRF protection and Standard Webhooks signing, the asynchronous BullMQ delivery pipeline with retries and auto-pause, the 14-day Delivery log housekeeping sweep, and the interactive Test webhook and Manual retry endpoints (ADR-0007):

1. **Pure Standard Webhooks signing & SSRF IP-range classifier (`apps/api/src/core/ports/webhook-sender/`).**
   - **Standard Webhooks HMAC-SHA256 signer** (pure module, tested directly):
     - Strips the `whsec_` prefix, base64-decodes the secret bytes, computes `HMAC-SHA256(secretBytes, `${webhookId}.${timestampSeconds}.${rawBody}`)`, and formats `v1,<base64>`.
     - Supports an optional secondary secret (active while `previousSecretExpiresAt > now`), emitting space-separated `v1,<currentSig> v1,<previousSig>` in `webhook-signature` for zero-downtime 24-hour rotation.
     - Emits headers: `Content-Type: application/json; charset=utf-8`, `User-Agent: Campie-Webhooks/1.0`, `X-Campie-Event: <eventType>`, `webhook-id: <eventId>`, `webhook-timestamp: <unixSeconds>`, `webhook-signature: <signatures>`, plus any decrypted custom headers (re-checking the reserved-header blocklist defensively).
   - **Pure SSRF IP classifier** (tested directly against comprehensive IPv4 & IPv6 vectors):
     - Classifies and rejects every non-public IP address: IPv4 loopback (`127.0.0.0/8`), unspecified (`0.0.0.0/8`), RFC1918 private (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`), CGNAT (`100.64.0.0/10`), link-local & cloud metadata (`169.254.0.0/16`), multicast (`224.0.0.0/4`), reserved/broadcast (`240.0.0.0/4`), benchmarking (`198.18.0.0/15`), TEST-NETs (`192.0.2.0/24`, `198.51.100.0/24`, `203.0.113.0/24`); IPv6 loopback (`::1`), unspecified (`::`), unique local (`fc00::/7`), link-local (`fe80::/10`), multicast (`ff00::/8`), documentation (`2001:db8::/32`), and **IPv4-mapped / IPv4-compatible / NAT64 IPv6** addresses (`::ffff:0:0/96`, `64:ff9b::/96`) unpacked and checked against the IPv4 rules.

2. **`WebhookSender` port and adapters (`apps/api/src/core/ports/webhook-sender/`).**
   - Abstract `WebhookSender` port registered alongside existing ports in `PortsModule` (wired by config, verified in `ports.integration.test.ts`):
     - `send(request: WebhookSendRequest): Promise<WebhookSendResult>` returning `{ ok, httpStatus, latencyMs, errorCode, responseSnippet }` (where `errorCode` is `'http_error' | 'redirect_blocked' | 'ssrf_blocked' | 'dns_failed' | 'tls_error' | 'timeout' | 'network_error' | null`).
   - **Production adapter (`HttpWebhookSender`)**:
     - Re-validates the URL with `validateWebhookUrl` (`https://`, port `443` only, no raw IP literals).
     - Performs `dns.lookup(hostname, { all: true })` right before connecting, verifies **every** returned IPv4/IPv6 address with the SSRF classifier (rejecting with `errorCode: 'ssrf_blocked'` if any resolved IP is non-public).
     - Opens the HTTPS request with a custom `lookup` / pinned socket connecting strictly to the validated IP while preserving TLS SNI (`servername: hostname`) and strict certificate verification (`rejectUnauthorized: true`) - blocking DNS rebinding.
     - Disables redirects (treats any `3xx` status as `errorCode: 'redirect_blocked'`, never follows `Location`).
     - Enforces a **10-second total timeout**, reads at most **4 KiB** of response body (aborting further reads immediately), strips control characters / normalizes UTF-8, and truncates the stored `responseSnippet` to **1 KiB** max.
   - **Fake/test adapter (`FakeWebhookSender`)**:
     - Used in tests and configurable locally so `apps/api/src/testing/network-guard.ts` stays untouched.
     - Records every outgoing request (URL, headers, raw body string, parsed JSON, timestamp) and allows tests to script responses (200, 500, 302 redirect, timeout, SSRF block, sequence of failures then recovery).

3. **Asynchronous BullMQ delivery job, retries, auto-pause and Audit logging (`apps/api/src/modules/organisations/webhooks/`).**
   - Define `deliverWebhookJob` (`scope: 'organisation'`, `ManualUnitOfWorkJobHandler`, BullMQ payload `{ deliveryId: string }` **IDs-only - never PII or secrets in Redis!**):
     - **Phase 1 (short UoW)**: load `webhook_delivery`, parent `webhook`, and `organisation.status`:
       - If Organisation is not `approved`, or Webhook was deleted/disabled, or target record was Erased (for any event other than `registration.erased`), mark delivery `cancelled` (if not already final) and stop without retrying (`UnrecoverableError`).
       - Delegate payload assembly to an injectable `WebhookPayloadAssembler` service (implemented with a `webhook.test` / stub registry in this issue and populated for all 15 domain events in Issue 129), parsing the result strictly through its Zod schema in `packages/schema/src/webhooks/`.
       - Decrypt signing secret (and `previous_secret_encrypted` if `previous_secret_expires_at > now`) and `custom_headers_encrypted`.
       - Close the DB transaction completely before performing network I/O.
     - **Phase 2 (outside UoW)**: sign the serialized JSON body and call `WebhookSender.send(...)`.
     - **Phase 3 (short UoW)**:
       - Update `webhook_deliveries` (`attempts + 1`, `http_status`, `latency_ms`, `error_code`, `response_snippet`, `status`, `next_retry_at`, `completed_at`).
       - Write a permanent metadata-only **Audit entry** (`webhook.deliver`, actor `system` or initiating admin for manual retries) storing `{ webhookId, webhookName, eventId, eventType, httpStatus, errorCode, attempt, status, payloadLevel, includedDownloadUrls }` on the target entity - never storing secrets, payload PII, or response body text.
       - On `2xx`: reset `webhooks.consecutive_failures = 0`, mark delivery `delivered`.
       - On non-retryable `ssrf_blocked`: mark delivery `failed` immediately (no retry), increment failure tracking, throw `UnrecoverableError`.
       - On retryable failure (non-`2xx`, timeout, network/TLS/DNS/redirect error): retry with exponential backoff up to **8 attempts over ~24 hours** (e.g. 30s, 2m, 10m, 30m, 1h, 3h, 6h, 12h). On final failure, mark delivery `failed`, increment `webhooks.consecutive_failures`, and check the **auto-pause circuit breaker**:
         - If `consecutive_failures >= 20` OR all deliveries over the last 72 hours failed with at least one failure before 72h ago: set `enabled = false`, `auto_paused_at = now`, record `webhook.auto_pause` Audit entry, and enqueue a Czech alert email (`webhook_auto_paused`) to all Organisation Owners.
   - **14-day Delivery log housekeeping**: add a daily recurring platform job (or extend existing housekeeping) deleting `webhook_deliveries` rows older than 14 days (leaving permanent `audit_entries` intact).

4. **Interactive Test webhook and Manual retry endpoints (`packages/schema/src/organisations/webhooks/`, `apps/api/src/modules/organisations/webhooks/`).**
   - `POST /organisation/webhooks/:webhookId/test`:
     - Access: Owner or Support grant with `allowWebhooks: true && allowWrites: true`.
     - Body: `{ eventType?: WebhookEventType }` (defaults to `'webhook.test'`; if an operational event is chosen, validates that it is valid and generates a clearly fake sample via `buildWebhookSamplePayload` matching the Webhook's `payloadLevel` and `includeDownloadUrls` - using obviously fake non-functional sample URLs on test, never real files).
     - Rate-limited per Organisation and per Webhook (e.g. 10 requests / minute per Organisation).
     - Executes synchronously through `WebhookSender.send(...)` outside a DB transaction (so the UI immediately gets `{ ok, eventId, eventType, httpStatus, latencyMs, errorCode, responseSnippet }`), stores a Delivery log row, and writes a permanent `webhook.test` Audit entry (with HTTP status code, no response body).
   - `POST /organisation/webhooks/:webhookId/deliveries/:deliveryId/redeliver`:
     - Access: Owner or Support grant with `allowWebhooks: true && allowWrites: true`.
     - Rate-limited per Organisation.
     - Refuses cleanly (`409 target_erased` / `409 organisation_not_approved` / `409 webhook_disabled`) if the target Registration was Erased, the Organisation is not approved, or the Webhook is disabled.
     - Creates a fresh delivery attempt (preserving or linking the original `eventId` and rebuilding the payload fresh from PostgreSQL) and enqueues `deliverWebhookJob`.

## Acceptance criteria

- [x] Pure unit tests verify Standard Webhooks HMAC-SHA256 signature generation (matching the Standard Webhooks test vector format `v1,<base64>` over `${id}.${timestamp}.${body}`), 24-hour dual-secret signature header formatting, and the SSRF IPv4/IPv6 classifier (loopback, RFC1918, CGNAT, `169.254.169.254`, ULA `fc00::/7`, link-local `fe80::/10`, multicast, IPv4-mapped IPv6 `::ffff:127.0.0.1` / `::ffff:169.254.169.254`, NAT64, and valid public IPs).
- [x] `HttpWebhookSender` unit/local tests (with mocked DNS / local test handler or pure socket-pinning test) verify redirect rejection (`3xx`), 4 KiB response-read cap + 1 KiB snippet truncation, 10s timeout mapping, and SSRF rejection on private DNS resolution.
- [x] Real-Postgres RLS integration tests with `FakeWebhookSender` verify:
  - Signed headers (`webhook-id`, `webhook-timestamp`, `webhook-signature`, `X-Campie-Event`, `User-Agent`) and decrypted custom headers are sent; dual signatures appear during the 24-hour rotation window and drop to one after expiry or revocation.
  - Redis job payload contains only `{ deliveryId }` (zero PII or secrets).
  - Deliveries are skipped/cancelled when Organisation is `pending` or `suspended`, or when Webhook is disabled.
  - Retry scheduling on 500/timeout, immediate non-retryable fail on `ssrf_blocked`, and auto-pause after 20 consecutive failures with `webhook.auto_pause` Audit entry + Czech email to all Owners.
  - Every delivery and test writes a permanent metadata-only Audit entry (`webhook.deliver` / `webhook.test`) containing `httpStatus`, `payloadLevel`, and `includedDownloadUrls`, and never secrets or response body text.
  - `POST .../test` returns immediate status/latency/response snippet for both `webhook.test` and a subscribed operational event; `POST .../redeliver` re-enqueues a fresh delivery; both enforce rate limits.
  - 14-day housekeeping sweep removes expired `webhook_deliveries` rows while leaving `audit_entries` untouched.
- [x] `apps/api/src/core/ports/ports.integration.test.ts` covers `WebhookSender`, and `network-guard.ts` remains completely active with zero outbound network calls during tests.

## Notes

- Spec sections: Outbound webhooks; Ports and adapters; Emails.
- ADR: `docs/adr/0007-outbound-webhooks.md`, `docs/adr/0004-backend-layering-controller-service-repository.md`.
- Keep DB transactions strictly closed while `WebhookSender.send(...)` awaits network I/O (`ManualUnitOfWorkJobHandler`).

## Review step

Run after completing this issue and before starting Issue 129:

- [x] **Checks pass**: `pnpm check-types`, `pnpm lint`, `pnpm test`, `pnpm build`, and `pnpm format:check` all pass with zero warnings.
- [x] **SSRF & egress security review**: inspect `HttpWebhookSender` line by line to confirm DNS lookup + IP classification runs on every attempt, socket connects to the pinned IP with TLS SNI + strict cert validation, redirects are disabled, response reads stop at 4 KiB, and IPv4-mapped IPv6 addresses cannot bypass private-IP checks.
- [x] **Redis & transaction hygiene review**: verify `deliverWebhookJob` payload carries only `{ deliveryId }` (no PII/secrets in Redis) and no PostgreSQL transaction is held open across `WebhookSender.send(...)`.
- [x] **Audit & retry verification**: verify `webhook.deliver`, `webhook.test`, and `webhook.auto_pause` Audit entries carry HTTP response status codes without leaking payloads/secrets, and verify Test/Redeliver rate limits and Owner auto-pause alert emails.
- [x] **Code review**: run `/code-review` (Standards + Spec) against this issue's diff and resolve any findings before moving to Issue 129.

## Comments

- Implemented `WebhookSender` port (`HttpWebhookSender` with strict URL validation, deadline-bounded DNS lookup, IPv4/IPv6 + IPv4-mapped/NAT64/6to4 SSRF classification, pinned TCP socket + TLS SNI/cert verification, redirect blocking, exact 4 KiB read cap + 1 KiB sanitized snippet; `FakeWebhookSender` for hermetic tests).
- Implemented Standard Webhooks HMAC-SHA256 signing + 24h dual-secret rotation headers, BullMQ `ManualUnitOfWorkJobHandler` 3-phase delivery pipeline with ~24h 8-attempt backoff schedule, 20-failure / 72h zero-success auto-pause circuit breaker with Czech Owner alert emails, 14-day Delivery log housekeeping sweep, and rate-limited `POST .../test` (`@ManualUnitOfWork(true)`) + `POST .../redeliver`.
- Two-axis code review findings resolved: bounded DNS lookup inside the 10s total deadline, treated premature response `close` before `end` as `network_error`, stopped reading at exact 4 KiB with `req.destroy()`, added `FOR UPDATE` row lock on Webhook failure updates, fixed 72h unbroken streak check (excluding `webhook.test` and honoring re-enable/success resets), extended `isTargetErased` to `participant` targets, added `timestamp` to `FakeWebhookSender`, forwarded webhook rate-limit env vars in `compose.yaml` / `deploy/compose.yaml`, and expanded integration tests.
