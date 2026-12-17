# 124 - API keys: data model, Bearer auth, proxy routing and Owner UI

Status: done
Stage: 1b
Episode: E19 External API
Blocked by: 10, 14, 19, 22, 23
Stories: 210

## What to build

Build the **API key** foundation that authenticates server-to-server requests on `https://api.<PLATFORM_DOMAIN>/v1/...`, routes them through the existing Caddy proxy boundary, and lets Organisation **Owners** manage keys safely:

1. **Database schema (RLS per Organisation, `apps/api/src/db/organisations/`).**
   - Table `api_keys` (RLS scoped by `organisation_id`):
     - `id` (UUIDv7), `organisation_id` (FK -> `organisations`), `name` (text, 1..100 chars), `key_prefix` (text, short non-secret display prefix e.g. first 12 chars of `cmp_<token>`), `key_hash` (unique text, SHA-256 hash of the full secret), `allowed_return_origins` (`text[]`, validated list of `https://...` origins; `http://localhost[:port]` permitted only when `APP_ENV !== 'production'`), `last_used_at` (timestamp nullable), `revoked_at` (timestamp nullable), `created_at` (timestamp), `created_by_admin_id` (uuid FK -> `admins`).
   - Unscoped lookup helper (inside the auth/access resolver, matching `organisation-host-cache` / session lookup patterns) that resolves an active `api_key` by `key_hash` together with its Organisation's approval status, never leaking keys across Organisations.
2. **Owner management API (`packages/schema/src/organisations/api-keys/`, `apps/api/src/modules/organisations/api-keys/`).**
   - `@Access('admin')` + `@RequirePermission('owner')` endpoints:
     - `GET /organisation/api-keys` - list the Organisation's API keys (metadata only: `id`, `name`, `keyPrefix`, `allowedReturnOrigins`, `lastUsedAt`, `revokedAt`, `createdAt`; never returns secret or hash).
     - `POST /organisation/api-keys` - create a named API key with optional `allowedReturnOrigins`; generates a high-entropy secret with `cmp_` prefix, returns the plaintext secret **once** in the response, and records an **Audit entry** (`api_key.create`, without the secret).
     - `PATCH /organisation/api-keys/:apiKeyId` - update `name` and/or `allowedReturnOrigins` on an active key; records an **Audit entry** (`api_key.update`). Refuses revoked keys.
     - `DELETE /organisation/api-keys/:apiKeyId` - permanently revokes the key (`revoked_at = now`); idempotent or 409 on already-revoked; records an **Audit entry** (`api_key.revoke`).
   - Validate `allowedReturnOrigins` strictly as pure origins (`scheme://host[:port]`, no path/query/fragment/credentials/trailing slash); enforce `https:` in production and allow `http://localhost` (with optional port) only in non-production.
3. **Bearer auth, `X-Client-Ip` resolution and rate limits (`apps/api/src/core/access/`, `apps/api/src/core/rate-limits/`).**
   - Add `'api-key'` to `AccessKind` in `AccessGuard` and `RequestScope`:
     - Skips cookie session and CSRF header checks (like `'gateway'` and `'webhook'`), never emits CORS headers.
     - Reads `Authorization: Bearer <token>`, looks up by constant-time / SHA-256 hash, refuses missing/malformed/unknown/revoked keys with `401 api_key_invalid`, and refuses pending or suspended Organisations with `403 organisation_not_approved` / `403 organisation_suspended`.
     - Opens the Organisation's RLS unit of work for the request and exposes `{ apiKeyId, apiKeyName, allowedReturnOrigins, clientIp }` on the request scope.
     - Parses optional `X-Client-Ip` header (single valid IPv4 or IPv6 via `node:net` `isIP`; invalid values ignored or rejected cleanly with `400`, falling back to caller IP when omitted).
     - Updates `last_used_at` throttled (e.g. at most once per 5 minutes per key) outside blocking hot paths so reads do not hammer PostgreSQL.
   - Add env-configured per-API-key rate-limit ceilings alongside existing per-IP and per-Organisation limits so spoofing `X-Client-Ip` can never bypass throttling.
4. **Proxy routing (`docker/caddy/`, `docker-compose.yml`, `deploy/compose.yaml`, `deploy/.env.example`).**
   - Route `api.<PLATFORM_DOMAIN>` (and `api.localhost` locally) through Caddy to the NestJS API:
     - `/v1/*` -> proxied to `/api/v1/*` with `X-Proxy-Secret` (still enforcing `X-Edge-Secret` from Traefik in production, per ADR-0001).
     - `/downloads/*` -> proxied to `/api/downloads/*` with `X-Proxy-Secret` so absolute signed download URLs work cleanly on `https://api.<PLATFORM_DOMAIN>/downloads/{token}`.
     - Any other path on `api.<PLATFORM_DOMAIN>` returns `404` (never serves the SPA or internal `/api/*` admin/guardian routes).
5. **Owner UI (`apps/app`, `Organizace -> Nastavení`).**
   - Owner-only **"API klíče"** section in Organisation settings (all UI copy in Czech through i18n):
     - List of active and revoked keys with name, display prefix (`cmp_...`), allowed return origins, created date, last used date, and revoke action with confirmation.
     - Create dialog returning the secret once with copy button and clear warning that it will not be shown again.
     - Edit dialog for updating key name and allowed return origins.

## Acceptance criteria

- [x] Non-Owner admins receive `403` on all `/organisation/api-keys` endpoints; Owners can create, list, update `name` / `allowedReturnOrigins` and revoke keys, with every action producing an `Audit entry` that never contains the secret.
- [x] Plaintext secret is returned only in the create response and never appears in `GET`, database columns or logs; storing uses a hash.
- [x] Requests to an `@Access('api-key')` route with a valid key resolve the key's Organisation into the RLS unit of work; invalid/revoked keys return `401 api_key_invalid`; pending or suspended Organisations return `403`.
- [x] Tenant isolation: Organisation A's API key can never access Organisation B's data, and Organisation B's Owners cannot view, edit or revoke Organisation A's keys.
- [x] `allowedReturnOrigins` rejects paths, wildcards, `javascript:` and plain `http://` origins (except `http://localhost` outside production).
- [x] Optional `X-Client-Ip` is parsed when valid and falls back to caller IP when omitted; per-API-key rate limits still trigger even when `X-Client-Ip` changes on every request.
- [x] Caddy configuration routes `api.<PLATFORM_DOMAIN>/v1/*` and `/downloads/*` to the API with `X-Proxy-Secret`, blocks requests without `X-Edge-Secret`, and returns `404` for non-`/v1` paths on the `api.` host.

## Notes

- Spec sections: External registration API; Identity, permissions and audit; Architecture.
- ADR: `docs/adr/0006-versioned-external-registration-api.md`, `docs/adr/0001-cookie-sessions-behind-same-origin-proxy.md`.
- Glossary: **API key** in `CONTEXT.md`.

## Comments

- Implemented `api_keys` table with PostgreSQL RLS (`organisation_isolation`) plus locked-down `SECURITY DEFINER` function `lookup_api_key_by_hash` for pre-unit-of-work hash lookups.
- Added Owner-only CRUD endpoints under `/organisation/api-keys` with pure origin validation (`normalizeReturnOrigins`), one-time `cmp_` secret generation, SHA-256 hashing, and full audit logging (`api_key.create`, `api_key.update`, `api_key.revoke`) without secrets or hashes.
- Added `@Access('api-key')` and `@RequestApiKey()` in `AccessGuard`/`AccessService` with Bearer auth, pending/suspended Organisation gating, optional `X-Client-Ip` parsing, 5-minute throttled `last_used_at` updates, and env-configured per-API-key and per-Organisation rate-limit ceilings.
- Updated `docker/caddy/Caddyfile`, `deploy/compose.yaml`, `compose.yaml`, and `apps/app/vite.config.ts` to route `api.<PLATFORM_DOMAIN>/v1/*` and `/downloads/*` cleanly through the proxy secret boundary and return `404` on other `api.` paths.
- Added the Owner-only "API klíče" management section in `Organizace -> Nastavení` with create/secret-reveal, edit, and revoke dialogs and Czech i18n strings.
- Verified with unit tests (`origin.test.ts`), real-Postgres RLS integration tests (`api-key.integration.test.ts`, `tenancy.integration.test.ts`, `access.integration.test.ts`, `env.integration.test.ts`, `audit-log.integration.test.ts`), `pnpm check-types`, `pnpm lint`, `pnpm build`, and `pnpm format:check`.
