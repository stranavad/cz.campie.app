# Versioned server-to-server external registration API

External websites owned by camp Organisations (starting with Tábor Domino's site) need to render dynamic registration forms and complete Registrations and card payments on their own domain without sending Guardians to Campie's hosted registration pages. We expose a dedicated, versioned, server-to-server REST API at `https://api.<PLATFORM_DOMAIN>/v1/...` authenticated by Organisation-scoped **API keys** (`Authorization: Bearer cmp_...`), decoupled from Campie's internal frontend routes under `/api/public-camps/...`.

This deliberately evolves two earlier decisions:

- **[ADR-0001](0001-cookie-sessions-behind-same-origin-proxy.md)**: browser sessions stay httpOnly cookies behind Caddy's same-origin proxy with no CORS. External `/v1` routes still enter through Traefik and Caddy (keeping `X-Edge-Secret` and `X-Proxy-Secret` mandatory) and still serve no browser CORS, but authenticate via Bearer **API key** with no cookies or CSRF header.
- **[ADR-0005](0005-shared-endpoint-contracts-shape-responses.md)**: versioning and OpenAPI were deferred until a consumer besides Campie's own frontend appeared. `/v1` introduces explicit versioned contracts in `packages/schema` and generates OpenAPI 3.1 + bundled Swagger UI directly from those Zod contracts, while preserving the rule of no DTO classes and no `@nestjs/swagger` decorators.

## Considered Options

- **Reusing `/api/public-camps/...` directly**: fewer files initially, but any frontend refactor in Campie could silently break external camp websites.
- **Browser-callable keyless API with CORS**: lets pure static sites call Campie directly from the browser, but opens cross-origin browser traffic, requires Origin/CORS management and bot protection inside Campie for third-party domains, and forfeits caller identity and revocation.
- **Per-Camp API keys**: narrows blast radius to one Camp, but adds key juggling for Organisations with multiple Camps on one website; since the external API can only read public Camp/Turnus/form metadata and submit Registrations, Organisation-scoping is simpler and safe.
- **Cloudflare Turnstile verification inside Campie**: Turnstile site keys are bound to each camp website's own domain, so Campie cannot verify external tokens without storing per-Organisation Turnstile secrets. Verifying Turnstile on the external site's own server before calling `/v1` keeps Campie simpler and bot-provider agnostic.
- **Webhooks / deploy hooks for static sites**: pushes rebuild notifications when a Turnus or form changes, but `remainingPlaces` and `availability` are live data anyway; live runtime fetches avoid webhook delivery queues, retries and SSRF hardening in v1.

## Consequences

- **Strict versioning contract**: `v1` is strictly additive-only (new endpoints, optional request fields with backwards-compatible defaults, additive response properties, new dynamic form fields). Any breaking change (renaming/removing endpoints, fields, enum values or error codes; tightening validation; changing types or nullability) requires a new major path prefix (`/v2/...`). A committed `openapi/v1.json` snapshot is checked in CI.
- **Resolved form schema**: `GET /v1/camps/:campSlug/registration-form` returns a fully resolved, self-describing list of core, enabled standard and custom fields with Czech labels and merged options (including platform options such as own transport), so external sites never hardcode Campie's internal field catalogue or i18n keys.
- **No Campie domain leak during registration**: `POST /v1/card-payments` accepts a `returnUrl` validated against `allowedReturnOrigins` configured by the Owner on the API key, `GET /v1/card-payments/:transactionId` serves payment results for the camp's own thank-you page, declaration PDFs stream via an authenticated endpoint so links never expire mid-form, and signed download URLs are absolute. The Guardian portal stays on `{subdomain}.<PLATFORM_DOMAIN>/portal`.
- **Resilient submission vs card payment**: Registration submission and Comgate card-payment kickoff remain two separate endpoints so a gateway outage never blocks securing a place.
- **Server-to-server IP and rate limits**: `/v1` accepts an optional `X-Client-Ip` header from the authenticated server for `declarationAnswers.ipAddress`, `Audit entry` IP and per-guardian throttling, always bounded by per-API-key and per-Organisation ceilings.
- **Source and accountability**: external submissions record `source: 'api'`, keep `Audit entry` actor `kind: 'guardian'`, and attach the API key reference in audit metadata.
