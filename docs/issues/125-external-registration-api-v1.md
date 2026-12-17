# 125 - External registration API v1: resolved form schema, Turnusy, pricing, submission and card payments

Status: done
Stage: 1b
Episode: E19 External API
Blocked by: 27, 30, 35, 36, 49, 81, 124
Stories: 211, 212, 214

## What to build

Build the complete, decoupled `/v1` server-to-server external registration API so external camp websites (starting with Tábor Domino) can render dynamic forms and complete registration and card payment entirely on their own domain:

1. **Pure resolved form-schema module (`packages/schema/src/camps/registration-form/` or `packages/schema/src/external-v1/`).**
   - Build a pure function that resolves a published `RegistrationFormVersion` + `CORE_FIELDS` + `REGISTRATION_FIELD_CATALOGUE` into a self-describing, ordered field list for external consumers:
     - Includes all locked core fields (`firstName`, `lastName`, `birthDate`, `guardianName`, `guardianEmail`, `guardianPhone`, `secondGuardianName`, `secondGuardianEmail`, `secondGuardianPhone`), all enabled (`optional` | `required`) standard fields, and all custom fields in display order.
     - Each resolved field carries: `key`, `kind` (`'core' | 'standard' | 'custom'`), `scope` (`'registration' | 'participant'`), `type` (`'short_text' | 'long_text' | 'email' | 'phone' | 'date' | 'birth_number' | 'number' | 'yes_no' | 'single_choice' | 'multiple_choice'`), resolved Czech `label` (never an internal i18n key), `hint` (`string | null`), `required` (`boolean`), `surcharge` / `needsVerification` (for `yes_no`), and resolved `options` (`{ value, label, surcharge, needsVerification }`, merging platform options such as `'own'` transport with Camp-configured boarding places).
   - Unit-test the pure resolver directly (standard fields off/optional/required, transport with `'own'` + boarding places, custom fields with surcharges/verification, stable keys, Czech labels present for every core and standard field).
2. **Dedicated versioned `v1` contracts (`packages/schema/src/external-v1/`).**
   - Define completely decoupled `defineEndpoint` contracts under `/v1/...` (never sharing response schemas with internal `/public-camps/...` routes so Campie UI refactors cannot silently break `v1`, per ADR-0006):
     - `GET /v1/camps` - list the Organisation's Camps (`id`, `name`, `slug`, `websiteUrl`, `description`, `cardPayments`, `invoiceRequests`, `hasPublishedForm`).
     - `GET /v1/camps/:campSlug` - Camp metadata (`id`, `name`, `slug`, `websiteUrl`, `description`, `contactName`, `contactEmail`, `contactPhone`, `accentColour`, `cardPayments`, `invoiceRequests`, `siblingDiscount`).
     - `GET /v1/camps/:campSlug/turnusy` - Turnusy with `id`, `name`, `startDate`, `endDate`, `place`, `minAge`, `maxAge`, `websiteUrl`, `basePrice`, `earlyBirdPrice`, `earlyBirdLastDay`, `priceNow`, `deposit`, `opensAt`, `closesAt`, `availability`, `remainingPlaces`.
     - `GET /v1/camps/:campSlug/registration-form` - `{ version, publishedAt, maxParticipants, fields, declarations }` where each declaration carries `id`, `text`, `mandatory`, `url`, and `hasFile` (`boolean` - pointing integrators to the dedicated file stream endpoint so links never expire mid-form).
     - `GET /v1/camps/:campSlug/declarations/:declarationId/file` - stream the decrypted declaration PDF for a declaration belonging to the Camp's latest published form (`404` if none).
     - `POST /v1/camps/:campSlug/price-preview` - live server-side price lines, `total`, `depositAvailable`, `depositTotal`, `discountCode` check (`applied | expired | exhausted | inactive | unknown`).
     - `POST /v1/camps/:campSlug/registrations` - submit Registration (`idempotencyKey`, `turnusId`, `submission`, `paymentChoice`, `discountCode`, `declarations`, `invoiceRequest`) -> `{ id, variableSymbol, total, depositTotal, payment }`.
     - `POST /v1/camps/:campSlug/registrations/prihlasky` - look up submitted Přihlášky by `idempotencyKey` (for 24h after submission), returning **absolute** signed download URLs (`https://api.<PLATFORM_DOMAIN>/downloads/{token}`, or `http://api.localhost/downloads/{token}` locally).
     - `POST /v1/card-payments` - start a Comgate card payment for `{ idempotencyKey, returnUrl? }` -> `{ redirectUrl, transactionId }`.
     - `GET /v1/card-payments/:transactionId` - return `{ state, amount, registrationId, variableSymbol, firstNames, payment }` (checking Comgate when still pending and recording paid transactions identically to `CardPaymentService.result`).
   - Support former-slug fallback on all `:campSlug` routes, matching `CampRepository.getBySlug`.
3. **Registration source `'api'`, Audit metadata and `X-Client-Ip`.**
   - Add `'api'` to `REGISTRATION_SOURCES` (`['public', 'api', 'admin']`) and update DB enum/check constraint + admin Registration detail and readable audit log labels in Czech (showing e.g. _"Externí API"_ and the API key name).
   - External submissions pass `source: 'api'`, keep `Audit entry` actor `kind: 'guardian'` with Guardian email and effective `clientIp` (`X-Client-Ip` or fallback caller IP), record `clientIp` on `declarationAnswers.ipAddress`, and include `{ apiKey: { id, name } }` in the `registration.submit` audit entry payload.
   - Apply per-guardian (`clientIp`), per-API-key, and per-Organisation rate limits on price preview, submission, Přihlášky lookup, card payment kickoff, and payment result lookup.
4. **Card payment custom `returnUrl` with origin allowlist.**
   - Extend `CardPaymentService` so external API callers can supply an optional `returnUrl`:
     - Validate that `returnUrl` is a valid URL whose `origin` is listed in the calling API key's `allowedReturnOrigins`; otherwise fail with `400 return_url_not_allowed`.
     - Append or substitute Comgate's transaction placeholder (`id=${id}`) cleanly on the caller's URL so Comgate returns directly to the external website's payment-result page; fall back to `{subdomain}.<PLATFORM_DOMAIN>/platba?id=${id}` only when `returnUrl` is omitted.
     - Keep submission and card-payment kickoff strictly separate so Comgate outages never block creating a Registration.
5. **External API controllers (`apps/api/src/modules/external-v1/`).**
   - Thin controllers decorated with `@Access('api-key')` and `@Endpoint(...)` delegating to existing domain services (`RegistrationService`, `CardPaymentService`, `PricePreviewService`, `RegistrationFormService`, `CampService`, `TurnusService`, `FileService`) with dedicated `v1` mappers.

## Acceptance criteria

- [x] Pure unit tests verify the resolved form schema for core fields, standard fields (off/optional/required), transport (`'own'` + Camp boarding places), custom fields (all types, surcharges, verification flags) and Czech labels.
- [x] All `/v1` endpoints work end-to-end against real PostgreSQL with RLS active: list Camps, get Camp (including former slug), list Turnusy, get resolved form, stream declaration PDF, preview price with Discount codes, submit Registration (including idempotency replay and concurrency for the last place), fetch Přihlášky with absolute signed URLs, start card payment and fetch card payment result.
- [x] `POST /v1/card-payments` rejects any `returnUrl` whose origin is not in the API key's `allowedReturnOrigins` with `400 return_url_not_allowed`, and accepts allowlisted origins without sending the Guardian to Campie's domain.
- [x] External submission stores `source = 'api'`, records forwarded `X-Client-Ip` on `declarationAnswers.ipAddress` and `Audit entry`, includes API key id/name in audit metadata, and triggers confirmation email + Přihláška PDF + team notification jobs.
- [x] Tenant isolation: Organisation A's API key cannot read Organisation B's Camps, Turnusy, forms, declaration files, Přihlášky or card payment transactions (even by guessed UUIDs or transaction IDs).
- [x] Unapproved/suspended Organisations and revoked keys are rejected on every `/v1` endpoint; Comgate failure on `POST /v1/card-payments` leaves the submitted Registration intact.

## Notes

- Spec sections: External registration API; Form engine; Registration, placement and declarations; Payments.
- ADR: `docs/adr/0006-versioned-external-registration-api.md`, `docs/adr/0005-shared-endpoint-contracts-shape-responses.md`.
- Keep all `/v1` schemas strictly separate from internal `/public-camps/...` contracts so future internal changes never alter `v1`.

## Comments

- Built the pure resolved form-schema module in `packages/schema/src/external-v1/resolved-form/` with compile-time-verified Czech labels for every core field, standard field and platform option (including `'own'` transport merged with Camp boarding places), plus full custom-field resolution and unit tests (`resolve-registration-form.test.ts`).
- Added strictly decoupled `/v1` contracts in `packages/schema/src/external-v1/` covering Camps, Turnusy, resolved form, declaration PDF streaming, price preview, submission, Přihlášky lookup, and Comgate card payments.
- Added `'api'` to `REGISTRATION_SOURCES` with Drizzle migration (`registration-source-api`), updated readable audit log formatting (`audit-changes.ts`, `audit-fields.ts`, `audit.json`), and added Czech source labels in Registration detail and admin home (`participants.json`, `admin-home.json`).
- Extended `CampService`, `RegistrationFormService`, `PricePreviewService`, `RegistrationService`, `CardPaymentService`, and `FileService` with external API v1 entry points enforcing per-guardian IP, per-API-key, and per-Organisation rate limits, `source: 'api'`, forwarded `X-Client-Ip`, `{ apiKey: { id, name } }` audit metadata, absolute signed `api.<PLATFORM_DOMAIN>/downloads/{token}` URLs, and `allowedReturnOrigins` validation (`400 return_url_not_allowed`) with Comgate `id=${id}` placeholder handling.
- Mounted thin `@Access('api-key')` controllers under `apps/api/src/modules/external-v1/` (`ExternalV1CampsController`, `ExternalV1RegistrationsController`, `ExternalV1CardPaymentsController`).
- Verified with unit tests (`resolve-registration-form.test.ts`), real-Postgres RLS integration tests (`external-v1.integration.test.ts`), `pnpm check-types`, `pnpm lint`, `pnpm build`, and `pnpm format:check`.
