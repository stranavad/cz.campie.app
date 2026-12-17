# 131 - Webhooks: OpenAPI 3.1 webhooks spec, Swagger UI docs and CI compatibility guard

Status: done
Stage: 1b
Episode: E20 Webhooks
Blocked by: 126, 129
Stories: 213, 216, 217

## What to build

Publish Campie's versioned `v1` outbound **Webhook** event payloads and Standard Webhooks verification contract in the public OpenAPI 3.1 specification and Swagger UI (`/v1/openapi.json` and `/v1/docs`), guarded by the existing CI compatibility snapshot (`openapi/v1.json`) with zero DTO classes and zero `@nestjs/swagger` decorators (ADR-0005, ADR-0006, ADR-0007):

1. **OpenAPI 3.1 `webhooks` generator integration (`packages/schema/src/external-v1/openapi.ts`).**
   - Populate the native OpenAPI 3.1 top-level `webhooks` map directly from `packages/schema/src/webhooks/` Zod schemas using Zod v4's `z.toJSONSchema`:
     - Document every event in `WEBHOOK_EVENT_TYPES` (`webhook.test` plus all 15 operational events) as a `POST` webhook operation.
     - Include all 3 payload variants (`minimal`, `standard`, `full`) via discriminated `oneOf` / named component schemas (clearly documenting optional `downloadUrl` / `downloadUrlExpiresAt` fields when `includeDownloadUrls` is enabled) plus concrete examples generated from `buildWebhookSamplePayload` (obviously fake Czech camp data only).
     - Document all standard request headers (`webhook-id`, `webhook-timestamp`, `webhook-signature`, `X-Campie-Event`, `User-Agent`) and expected receiver responses (`2xx` accepted within 10s, non-`2xx` retried up to 8 times over ~24h, `3xx` redirects not followed).
   - Add concise integrator documentation in the OpenAPI `info.description` (or dedicated Webhook tag/section rendered cleanly in Swagger UI at `/v1/docs`) covering:
     - Standard Webhooks HMAC-SHA256 verification formula (`${webhook-id}.${webhook-timestamp}.${rawBody}`) with a short Node.js/TypeScript verification snippet and 24-hour dual-signature rotation handling.
     - Optional custom headers for no-code receivers such as n8n Header Auth.
     - At-least-once delivery, `eventId` deduplication, 10-second timeout, retry schedule, auto-pause behavior, and strict additive-only `v1` compatibility guarantee (any breaking change to existing webhook fields requires `v2`).

2. **Snapshot regeneration & CI parity guard (`openapi/v1.json`, `packages/schema/src/external-v1/`, `apps/api/src/modules/external-v1/`).**
   - Run `pnpm openapi:generate` to update the committed `openapi/v1.json` snapshot cleanly and deterministically.
   - Add automated unit and integration tests verifying:
     - **1:1 Event parity**: every event in `WEBHOOK_EVENT_TYPES` is present in the generated OpenAPI 3.1 `webhooks` object (and vice versa), so no new Webhook event can ship undocumented.
     - **Valid OpenAPI 3.1 structure**: `GET /v1/openapi.json` returns valid OpenAPI 3.1.0 JSON containing both `paths` and `webhooks`, and `GET /v1/docs` continues serving CSP-clean bundled Swagger UI with zero external CDN requests.
     - **Snapshot drift check**: `pnpm openapi:check` passes in CI and fails whenever any webhook schema in `packages/schema/src/webhooks/` changes without regenerating `openapi/v1.json`.

## Acceptance criteria

- [x] `GET /v1/openapi.json` returns valid OpenAPI 3.1.0 JSON including the complete top-level `webhooks` map covering `webhook.test` and all 15 operational events across `minimal`, `standard`, and `full` payload levels, plus Standard Webhooks headers and fake sample payloads.
- [x] `GET /v1/docs` renders the OpenAPI 3.1 `webhooks` section and verification guide cleanly using only locally bundled assets (no external CDN calls).
- [x] Automated parity test fails if any event in `WEBHOOK_EVENT_TYPES` is missing from `openapi.webhooks` or if an unknown event lingers in `openapi.webhooks`.
- [x] `pnpm openapi:check` passes with the regenerated `openapi/v1.json` and detects drift when a webhook Zod schema changes; CI workflow enforces it automatically.
- [x] Zero DTO classes and zero `@nestjs/swagger` decorators introduced (ADR-0005, ADR-0006, ADR-0007 preserved).

## Notes

- Spec sections: External registration API; Outbound webhooks.
- ADR: `docs/adr/0007-outbound-webhooks.md`, `docs/adr/0006-versioned-external-registration-api.md`, `docs/adr/0005-shared-endpoint-contracts-shape-responses.md`.

## Review step

Run after completing this issue (and as the final verification gate for Episode E20 Webhooks):

- [x] **Checks pass**: `pnpm format:check`, `pnpm openapi:check`, `pnpm check-types`, `pnpm lint`, `pnpm build`, and `pnpm test` all pass with zero warnings.
- [x] **Contract & parity check**: inspect `openapi/v1.json` diff to confirm every Webhook event schema, Standard Webhooks header, and sample payload is accurate, deterministic, free of real personal data, and strictly additive on top of existing `/v1` REST paths.
- [x] **Swagger UI visual check**: load `/v1/docs` locally and confirm the `webhooks` section, `minimal`/`standard`/`full` schemas, and HMAC verification instructions render cleanly with zero console or CSP errors.
- [x] **End-to-end E20 checklist**: confirm all 5 issues (`#127`-`#131`) satisfy [ADR-0007](../adr/0007-outbound-webhooks.md), `docs/spec.md` stories `215`-`220`, and `docs/plan.md` statuses, and verify [Issue 123](123-update-dpa-and-privacy-notices-for-health-and-vedouci.md) reflects the outbound Webhook DPA checklist before production rollout.
- [x] **Code review**: run `/code-review` (Standards + Spec) against this issue's diff and resolve any findings before closing Episode E20.

## Comments

- Added `packages/schema/src/external-v1/openapi-webhooks.ts` and wired it into `buildExternalV1OpenApiDocument()` to emit the native OpenAPI 3.1.0 top-level `webhooks` map directly from `@repo/schema/webhooks` via Zod v4 `z.toJSONSchema` (all 16 events in `WEBHOOK_EVENT_TYPES`, 48 named `Webhook<Event><Level>` component schemas with `oneOf` + `payloadLevel` discriminator, 5 reusable Standard Webhooks / Campie header parameters, concrete fake examples from `buildWebhookSamplePayload` including `standardWithDownloadUrls`/`fullWithDownloadUrls` on file-bearing events, receiver `2XX`/`3XX`/`4XX`/`5XX` responses, and an integrator guide with Node.js/TypeScript HMAC-SHA256 verification snippet, 24h dual-secret rotation, n8n Header Auth, retry/auto-pause guarantees, and additive-only `v1` policy).
- Regenerated `openapi/v1.json` via `pnpm openapi:generate` (strictly additive on top of existing `/v1` REST paths), updated `scripts/openapi-v1.mjs` drift message, updated Swagger UI `<title>`, and extended `docs/issues/123` Section 4 & Acceptance criteria for outbound Webhooks DPA/privacy review.
- Added 1:1 `WEBHOOK_EVENT_TYPES` parity unit tests in `packages/schema/src/external-v1/openapi.test.ts` and verified `/v1/openapi.json` + bundled CSP-clean Swagger UI (`swagger-ui-dist@^5.36.0`) in `apps/api/src/modules/external-v1/external-v1-docs.integration.test.ts`.
- Resolved all Standards + Spec review findings: aligned delivery engine with OpenAPI docs (`redirect_blocked` now fails immediately without retry in `WebhookDeliveryService`, and `MAX_WEBHOOK_DELIVERY_ATTEMPTS = WEBHOOK_RETRY_DELAYS_MS.length + 1` = 9 total attempts so all 8 retries including the 12h delay execute), fixed `Platform operator` glossary wording, qualified `data.source` on `payment.recorded`, added empty-secret guard in `verifyCampieWebhook`, deduplicated `toCleanJsonSchema`, and simplified `webhook.test` component/operation names.
- Final E20 verification: `pnpm format:check`, `pnpm openapi:check`, `pnpm check-types`, `pnpm lint` (0 warnings), `pnpm build` (4/4 packages), `@repo/schema` (57 files / 476 tests), `api` unit (13 files / 117 tests), and real-Postgres RLS integration suite across `webhooks/`, `external-v1/`, `audit-log/`, `support-access/`, and `erasure/` (8 files / 52 tests) all pass.
