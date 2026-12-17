# 126 - External API v1: OpenAPI 3.1 generator, Swagger UI and CI compatibility guard

Status: done
Stage: 1b
Episode: E19 External API
Blocked by: 125
Stories: 213

## What to build

Generate machine-readable OpenAPI 3.1 documentation directly from the `/v1` Zod endpoint contracts, serve interactive Swagger UI for external implementators, and guard `/v1` against accidental breaking changes in CI:

1. **OpenAPI 3.1 generator from `/v1` Zod contracts (`packages/schema/src/external-v1/openapi.ts`).**
   - Build a single source of truth registry listing every `/v1` `defineEndpoint` contract (plus the binary PDF stream endpoint `GET /v1/camps/:campSlug/declarations/:declarationId/file`).
   - Generate a valid **OpenAPI 3.1.0** document using Zod v4's built-in JSON Schema conversion (`z.toJSONSchema`), preserving ADR-0005's rule of **no DTO classes and no `@nestjs/swagger` decorators**:
     - Documents Bearer auth security scheme (`Authorization: Bearer cmp_<token>`), optional `X-Client-Ip` header parameter, all path/query/body/response schemas, HTTP status codes, and structured error response schemas (`{ code, message, fields }`) with documented machine-readable error codes.
     - Sets server URLs (`https://api.campie.cz` and local dev server), version (`1.0.0`), and concise English/Czech integrator notes (idempotency keys, additive-only `v1` versioning policy, Guardian portal handoff, external Turnstile guidance).
2. **Public OpenAPI JSON & bundled Swagger UI (`apps/api/src/modules/external-v1/`).**
   - `GET /v1/openapi.json` (`@Access('unscoped')` - public, no API key needed): serves the generated OpenAPI 3.1 JSON with clean cache headers.
   - `GET /v1/docs` (`@Access('unscoped')` - public, no API key needed): serves interactive **Swagger UI** from locally bundled `swagger-ui-dist` assets (zero third-party CDN dependencies, CSP-compliant, with the "Authorize" Bearer token flow pointing at `/v1/openapi.json`).
   - Verify Caddy routes `/v1/openapi.json` and `/v1/docs` (and its static assets under `/v1/docs/*`) cleanly on `api.<PLATFORM_DOMAIN>` and `api.localhost`.
3. **Committed snapshot & CI compatibility guard (`openapi/v1.json`, root `package.json`, `.github/workflows/`).**
   - Add a script (`pnpm openapi:generate` / `pnpm openapi:check`) that writes deterministic, formatted `openapi/v1.json` from the `/v1` contracts and fails in CI if the committed `openapi/v1.json` is out of date with the code.
   - Add an automated test verifying that every `@Access('api-key')` `/v1` controller route is present in the OpenAPI registry and that the generated document validates cleanly as OpenAPI 3.1 (preventing undocumented routes or broken schemas).

## Acceptance criteria

- [x] `GET /v1/openapi.json` returns valid OpenAPI 3.1 JSON publicly without an API key, covering every `/v1` endpoint, Bearer auth, `X-Client-Ip`, request/response schemas and structured error codes.
- [x] `GET /v1/docs` renders interactive Swagger UI publicly using locally bundled assets (no external CDN requests) and loads `/v1/openapi.json`.
- [x] A test asserts complete parity between all registered `/v1` NestJS controller routes and the OpenAPI registry so no `/v1` endpoint can ship undocumented.
- [x] `pnpm openapi:check` passes when `openapi/v1.json` matches the contracts and fails when a contract changes without regenerating the snapshot, and is wired into CI.
- [x] Zero DTO classes and zero `@nestjs/swagger` decorators introduced (ADR-0005 and ADR-0006 preserved).

## Notes

- Spec sections: External registration API.
- ADR: `docs/adr/0006-versioned-external-registration-api.md`, `docs/adr/0005-shared-endpoint-contracts-shape-responses.md`.

## Comments

- Built the OpenAPI 3.1.0 generator (`packages/schema/src/external-v1/openapi.ts`) directly from the `/v1` Zod `defineEndpoint` contracts and the binary declaration PDF endpoint using Zod v4 `z.toJSONSchema` (zero DTO classes, zero `@nestjs/swagger` decorators). Documents Bearer auth (`cmp_<token>`), optional `X-Client-Ip`, structured `ErrorResponse` with machine-readable error codes, servers, and integrator notes.
- Added public `@Access('unscoped')` documentation endpoints (`ExternalV1DocsController` / `ExternalV1DocsService`) serving `GET /v1/openapi.json` and CSP-clean Swagger UI at `GET /v1/docs` backed exclusively by locally bundled `swagger-ui-dist` assets under `/v1/docs/:asset` (zero external CDN requests, allowlisted filenames only).
- Added `scripts/openapi-v1.mjs`, root `pnpm openapi:generate` / `pnpm openapi:check` scripts, committed `openapi/v1.json`, and wired `pnpm openapi:check` into `.github/workflows/ci.yml`.
- Verified with unit tests (`openapi.test.ts`), real-app integration + 1:1 NestJS controller-to-OpenAPI route parity tests (`external-v1-docs.integration.test.ts`), drift detection check on `pnpm openapi:check`, and the full workspace suite (`pnpm format:check`, `pnpm openapi:check`, `pnpm check-types`, `pnpm lint`, `pnpm build`, `pnpm test`).
