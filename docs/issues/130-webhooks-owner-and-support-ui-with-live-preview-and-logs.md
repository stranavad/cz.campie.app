# 130 - Webhooks: Owner & support UI, live JSON/TypeScript preview, Test and Delivery log

Status: done
Stage: 1b
Episode: E20 Webhooks
Blocked by: 128, 129
Stories: 215, 216, 218, 219, 220

## What to build

Build the Czech admin interface for managing **Webhooks** next to **API klíče** in `Organizace -> Nastavení`, expose the Webhooks view safely to Platform operators holding an `allowWebhooks` Support access grant, add the `Webhooky` checkbox to Support access creation, and deliver live JSON/TypeScript payload previews, interactive Test webhook execution, and the 14-day Delivery log (ADR-0007):

1. **Navigation, route and Support access UI (`apps/app/src/features/organisation-settings/`, `apps/app/src/core/platform-shell/`, `apps/app/src/routes/platform/`).**
   - Add **`WebhooksSection`** directly next to `ApiKeysSection` on `OrganisationSettingsPage` (`apps/app/src/routes/platform/nastaveni.tsx`) for **Owners**.
   - Add a dedicated scoped route (e.g. `/platform/webhooky`) rendering the same `WebhooksSection` and show a `"Webhooky"` navigation entry for a Platform operator currently inside an Organisation under a Support grant with `allowWebhooks: true` - without opening the rest of Owner-only `Organizace -> Nastavení` (identity, payment keys, users, API keys, full export).
   - Respect Support grant permissions in the UI:
     - `allowWrites: false` -> read-only view (lists Webhooks and opens the 14-day Delivery log; hides/disables Create, Edit, Delete, Toggle, Rotate secret, Test, and Manual retry).
     - `allowWrites: true` without `health` -> allows managing `minimal`/`standard` Webhooks, Test, and Manual retry, and disables the `full` payload option with a clear Czech tooltip explaining that `Health` support access is required.
   - Update `SupportAccessSection` (`apps/app/src/features/organisation-settings/components/support-access-section/`):
     - Add an unchecked-by-default `"Webhooky"` (`allowWebhooks`) checkbox when granting Support access, with concise Czech helper text explaining that read-only allows inspecting settings and delivery logs, and write allows editing/testing (excluding `full` sensitive payloads unless `Zdravotní údaje` is also granted).
     - Show `Webhooky` in the active/historical Support grant summary badges.

2. **Webhooks list and management dialogs (`apps/app/src/features/organisation-settings/components/webhooks-section/`).**
   - **Webhook list**:
     - Displays each Webhook's name, target `https://` URL, status badge (`Aktivní`, `Pozastaveno`, or warning `Automaticky pozastaveno` with timestamp/reason), Camp scope (`Všechny tábory` or Camp names), subscribed events count, payload level badge (`Minimální`, `Standardní`, or highlighted warning badge `Plný (citlivé údaje)` + optional `Odkazy ke stažení`), custom header names count, and last delivery summary (relative time + HTTP status badge).
     - Shows remaining quota (`N / 10 webhooků`) and clear banner when the Organisation is `pending` or `suspended` (explaining settings can be prepared now, while deliveries run only when approved).
     - Actions per Webhook: quick Enable/Pause switch, **Otestovat**, **Historie doručení**, **Obnovit tajný klíč**, **Upravit**, **Smazat** (with confirmation).
   - **Create / Edit Webhook dialog**:
     - Fields: Name, strict `https://` URL (inline Czech validation matching `validateWebhookUrl`, explicitly noting HTTPS port 443 only), Camp filter (`Všechny tábory` vs Camp multi-select when the Organisation has >1 Camp), grouped event checkboxes (Registrace, Platby a fakturace, Souhlasy, Dokumenty, Zdravotní list, Táborová pošta) with select-all per group, Payload level radio cards (`minimal`, `standard`, `full`), independent `Zahrnout dočasné odkazy ke stažení souborů (platnost 15 min)` switch (hidden/disabled on `minimal`), and Custom headers editor (up to 3 key/value pairs; existing headers show only their header name as write-only pills with Replace/Remove controls, never displaying saved values).
     - **Mandatory GDPR warning & confirmation checkbox** whenever `payloadLevel === 'full'` or `includeDownloadUrls` is newly enabled:
       - Prominent alert banner clearly informing the Owner in Czech that **once a Webhook is sent, the transmitted data leaves Campie and is no longer under Campie's protection**, and that all Organisation Owners will be notified by email.
       - Required checkbox (`acknowledgeExternalTransfer`) blocking submit until ticked.
   - **Live Payload Preview panel (inside Create/Edit dialog & inspectable from list)**:
     - Driven directly by `buildWebhookSamplePayload` and `generateWebhookTypeScriptTypes` from `packages/schema/src/webhooks/`.
     - Event picker defaulting to the first selected event, with a **JSON příklad / TypeScript typy** tab switcher that updates live whenever subscribed events, `payloadLevel`, or `includeDownloadUrls` change, plus 1-click **Kopírovat** button and a compact Standard Webhooks verification header note (`webhook-id`, `webhook-timestamp`, `webhook-signature`).
   - **One-time signing secret dialog (Create & Rotate)**:
     - Mirrors `ApiKeyCreateDialog`: displays the `whsec_...` signing secret **once** with a Copy button and clear warning that it will never be shown again.
     - During a 24-hour dual-signing rotation window, displays a banner on the Webhook card showing when the previous secret expires and a **"Zneplatnit předchozí klíč ihned"** button.

3. **Interactive Test webhook dialog & 14-day Delivery log drawer.**
   - **Test webhook dialog**:
     - Lets the Owner/support user choose `Testovací ping (webhook.test)` or any of the Webhook's subscribed event types, click **"Odeslat testovací webhook"**, and immediately inspect the result: success/failure badge, HTTP status code, latency (`ms`), `eventId`, error code if any, and sanitized response snippet.
   - **Delivery log drawer/sheet**:
     - Displays the 14-day metadata-only Delivery log (filterable by status and event type, paginated) showing timestamp, event type, `eventId`, status badge (`Doručeno`, `Opakuje se`, `Selhalo`, `Zrušeno`), attempt count, HTTP status code, latency (`ms`), expandable error/response snippet (max 1 KiB), and a **"Znovu odeslat"** (Manual retry) button (with clear Czech error message if the Registration was Erased or rate limit hit).
     - Includes a direct link to the Organisation's **Audit log** filtered to Webhook actions (`webhook.*`) so Owners can inspect the permanent audit history and HTTP response codes beyond 14 days.

4. **Czech i18n and UI conventions (`apps/app/src/locales/cs/`).**
   - Every visible string goes through the Czech i18n translation files; zero hardcoded strings.
   - Use hyphens `-`, never em-dashes, in all copy.
   - Follow existing Campie visual system, dark/light theme support, and responsive mobile layout (`apps/app/AGENTS.md`).

## Acceptance criteria

- [x] `Organizace -> Nastavení` shows the **Webhooky** section right next to **API klíče** for Owners, with Create, Edit, Delete, Enable/Pause, Rotate secret (plus 24h dual-window status & immediate revoke), Test webhook, and 14-day Delivery log all working end-to-end against the backend.
- [x] Live Payload Preview updates immediately in both **JSON příklad** and **TypeScript typy** tabs as the user toggles events, `payloadLevel`, and `includeDownloadUrls`, with working Copy buttons.
- [x] Selecting `full` or `includeDownloadUrls` displays the Czech GDPR warning explicitly stating that data sent via Webhook is no longer under Campie's protection and blocks saving until the confirmation checkbox is ticked.
- [x] `SupportAccessSection` includes the unchecked-by-default `Webhooky` checkbox; an operator entering with `allowWebhooks: true` can reach `/platform/webhooky` without seeing other Owner-only settings, sees read-only UI when `allowWrites: false`, and cannot select `full` when `health` is not in the grant.
- [x] Test webhook dialog shows real-time HTTP status code, latency, and truncated response snippet; Delivery log drawer displays 14-day history with Manual retry and links to the Audit log browser.
- [x] All UI strings live in `apps/app/src/locales/cs/` in natural Czech with zero em-dashes, zero `any`, and clean `pnpm check-types`, `pnpm lint`, and `pnpm build`.

## Notes

- Spec sections: Outbound webhooks; Identity, permissions and audit; Other.
- ADR: `docs/adr/0007-outbound-webhooks.md`.
- Reuse existing patterns from `ApiKeysSection` (`apps/app/src/features/organisation-settings/components/api-keys-section/`) and `SupportAccessSection`.

## Review step

Run after completing this issue and before starting Issue 131:

- [x] **Checks pass**: `pnpm check-types`, `pnpm lint`, `pnpm test`, `pnpm build`, and `pnpm format:check` all pass with zero warnings across `apps/app` and `packages/schema`.
- [x] **UX & Czech copy review**: verify every label, badge, error message, and GDPR notice is natural Czech through i18n with zero em-dashes, and explicitly communicates that data leaves Campie's protection once sent via a Webhook.
- [x] **Secret & permission UI review**: confirm `whsec_...` is shown only in the one-time reveal modal, custom header values are write-only (never echoed back), and Support grant read-only / non-Health `full` restrictions match the backend rules.
- [x] **Live preview accuracy check**: verify the JSON example and TypeScript types in the editor match the actual `packages/schema/src/webhooks/` schemas for `minimal`, `standard`, and `full` with and without `includeDownloadUrls`.
- [x] **Code review**: run `/code-review` (Standards + Spec) against this issue's diff and resolve any findings before moving to Issue 131.

## Comments

- Added `WebhooksSection` directly next to `ApiKeysSection` in `OrganisationSettingsPage` and a dedicated `/platform/webhooky` route (`WebhooksPage`) with sidebar navigation visible to Platform operators holding an active `allowWebhooks: true` Support grant without exposing other Owner-only settings.
- Updated `SupportAccessSection` (form, active grant, history) and `console/SupportList` with the unchecked-by-default `Webhooky` (`allowWebhooks`) checkbox, Webhooks-only grant support, `Webhooky` badges, and direct redirect to `/platform/webhooky` when entering a Webhooks-only grant.
- Built the complete Webhooks UI (`apps/app/src/features/organisation-settings/components/webhooks-section/`): scannable Webhook cards (quota, status/auto-paused banner, sensitivity & download-URLs badges, Camp scope, last HTTP delivery, 24h dual-secret rotation banner + immediate revoke, quick enable/pause switch), two-column Create/Edit dialog with live JSON/TypeScript preview powered by `@repo/schema/webhooks`, mandatory Czech GDPR external-transfer warning & confirmation checkbox, 3-state write-only custom headers editor, one-time `whsec_...` secret reveal dialog, interactive Test webhook dialog, and 14-day Delivery log modal with status/event filters, cursor pagination, manual retry, and direct link to `/platform/historie?area=webhooks` (added dedicated `'webhooks'` Audit area in `@repo/schema/audit` & `audit.json`).
- Resolved all Standards + Spec review findings: matched backend `health_permission_required` enforcement across Edit/Re-enable/Rotate/Revoke/Redeliver on existing `full` webhooks for Support without `health`, separated toggle vs edit mutations, made `AuditLogPage` URL-driven, upgraded custom headers to 3-state `'keep' | 'replace' | 'clear'` with stable keys, eliminated unsafe type assertions, fixed HTML nesting & mobile touch targets & disclosure ARIA attributes, guarded clipboard/timer cleanup, and polished Czech copy & plurals.
- Verified with `pnpm format:check`, `pnpm check-types`, `pnpm lint` (0 warnings), `@repo/schema` tests, `api` unit tests, and `pnpm --filter app build`.
