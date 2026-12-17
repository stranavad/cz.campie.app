# Implementation plan: Campie (v1)

Source: `docs/spec.md`, glossary `CONTEXT.md`, decisions `docs/adr/`. Issue files: `docs/issues/NN-<slug>.md` (all core stages 1a, 1b, 2, 3 and After the season, plus the website starter kit).

**Episode** = a demoable vertical chunk. **Issue** = one agent-sized ticket ending in tests on one of the two seams (API against real PostgreSQL with RLS, or a pure module). `Blocked by` lists issue numbers. Status uses `docs/agents/triage-labels.md`.

## Stage 1a - registration opens (February 2027)

### E0 Foundation - "empty platform runs locally and in CI"

| #   | Issue                                                           | Status | Blocked by |
| --- | --------------------------------------------------------------- | ------ | ---------- |
| 01  | Verify stack versions, record as ADR                            | done   | -          |
| 02  | Repo scaffold: pnpm + Turborepo, api/app/schema, AGPL, lint, CI | done   | 01         |
| 03  | Docker Compose local stack                                      | done   | 02         |
| 04  | Spike: RustFS as S3 for the AWS SDK                             | done   | 03         |
| 05  | Spike: Neon WebSocket driver with `SET LOCAL` in transactions   | done   | 02         |
| 06  | Ports and adapters skeleton                                     | done   | 02, 04     |
| 07  | DB core: Drizzle, RLS, non-bypass role, unit of work            | done   | 05, 06     |
| 08  | API test harness with real PostgreSQL and port fakes            | done   | 07         |
| 09  | Encryption core: per-Organisation data keys                     | done   | 08         |
| 10  | Audit log core                                                  | done   | 08         |
| 11  | Background jobs with Organisation context                       | done   | 08         |
| 12  | Encrypted file service and short-lived download links           | done   | 06, 09     |
| 13  | Frontend scaffold: hostname mode, i18n, `/api` proxy            | done   | 02         |
| 14  | Cookie sessions, CSRF, Organisation resolution                  | done   | 08, 13     |
| 15  | PDF pipeline                                                    | done   | 06, 11     |
| 16  | Email pipeline: React templates, two streams                    | done   | 11         |

### E1 Organisations and identity - "a camp signs up, gets approved, invites colleagues"

| #   | Issue                                         | Status | Blocked by |
| --- | --------------------------------------------- | ------ | ---------- |
| 17  | Organisation signup                           | done   | 10, 14, 16 |
| 18  | Admin password auth                           | done   | 14, 16     |
| 19  | Memberships, permission areas, Owners         | done   | 17, 18     |
| 20  | Invitations and user management               | done   | 19         |
| 21  | Platform operator console with mandatory TOTP | done   | 19         |
| 22  | Rate limiting                                 | done   | 14         |
| 23  | Organisation settings and branding            | done   | 12, 19     |
| 70  | Email verification and safe invitation accept | done   | 17, 20, 67 |

### E2 Camp setup - "admin configures a Camp end to end"

| #   | Issue                                                        | Status | Blocked by |
| --- | ------------------------------------------------------------ | ------ | ---------- |
| 24  | Camps, slugs, module switches                                | done   | 19         |
| 25  | Turnusy with price list, Deposit and dates                   | done   | 24         |
| 26  | Pricing pure module                                          | done   | 02         |
| 27  | Sibling discount and Discount codes                          | done   | 25, 26     |
| 28  | Form engine pure module                                      | done   | 02         |
| 29  | Standard field catalogue                                     | done   | 28         |
| 30  | Form builder and form versions                               | done   | 24, 28     |
| 31  | Registration declarations                                    | done   | 12, 30     |
| 32  | Email texts, notification recipients, contact-edit lock date | done   | 16, 24     |

### E3 Public registration - "guardian registers and gets a confirmation"

| #   | Issue                                    | Status | Blocked by |
| --- | ---------------------------------------- | ------ | ---------- |
| 33  | Public landing, Camp and Turnus pages    | done   | 13, 23, 25 |
| 34  | Public form with live price              | done   | 27, 30, 33 |
| 35  | Submission and placement                 | done   | 10, 31, 34 |
| 36  | Přihláška PDF with QR platba             | done   | 15, 35     |
| 37  | Confirmation and new-Registration emails | done   | 32, 36     |

### E4 Money - "payments are tracked"

| #   | Issue                                   | Status | Blocked by |
| --- | --------------------------------------- | ------ | ---------- |
| 38  | Payment ledger, amount due now, Overdue | done   | 35         |

### E5 Guardian portal - "guardian comes back"

| #   | Issue                                                   | Status | Blocked by |
| --- | ------------------------------------------------------- | ------ | ---------- |
| 39  | Guardian login link and sessions                        | done   | 14, 16, 35 |
| 40  | Portal: Registrations, balance, QR, Přihláška           | done   | 36, 38, 39 |
| 41  | Portal: contact edits, guardian emails, new form fields | done   | 30, 39     |

### E6 Admin Registrations - "admin runs the season"

| #   | Issue                                                   | Status      | Blocked by |
| --- | ------------------------------------------------------- | ----------- | ---------- |
| 42  | Participant list with search and Selected Turnus        | done        | 19, 35     |
| 43  | Registration detail and change history                  | done        | 38, 42     |
| 44  | Admin create, edit and move Registration                | done        | 43         |
| 45  | Cancel, Cancel all, access emails, regenerate Přihláška | done        | 37, 44     |
| 46  | Simple Participant export                               | done        | 42         |
| 47  | Public data and processors page                         | in-progress | 13         |

## Stage 1b - before payments and paperwork are due (April 2027)

| #   | Issue                                          | Episode      | Status | Blocked by |
| --- | ---------------------------------------------- | ------------ | ------ | ---------- |
| 48  | Comgate adapter with per-Organisation keys     | E4           | done   | 23, 38     |
| 49  | Card payment on submission and from the portal | E4           | done   | 40, 48     |
| 50  | Payment reminders                              | E4           | done   | 38, 42     |
| 51  | Consents: model, versions, editor              | E7 Consents  | done   | 12, 24     |
| 52  | Starter Consents                               | E7           | done   | 51         |
| 53  | Consent signing and signed PDF                 | E7           | done   | 15, 39, 51 |
| 54  | Withdraw, re-sign, Declined items              | E7           | done   | 53         |
| 55  | Admin Consent status and downloads             | E7           | done   | 53         |
| 56  | Document types                                 | E8 Documents | done   | 12, 24     |
| 57  | Guardian document upload                       | E8           | done   | 39, 56     |
| 58  | Admin document review and Internal documents   | E8           | done   | 57         |
| 59  | Participant checklist                          | E5           | done   | 41, 53, 57 |
| 60  | Open-items reminder                            | E5           | done   | 59         |
| 61  | Turnus overview and list filters               | E6           | done   | 38, 42, 59 |
| 62  | Export presets and payments export             | E6           | done   | 46         |
| 63  | Support access                                 | E9 Trust     | done   | 10, 21     |
| 64  | Feedback and problem reports                   | E9           | done   | 21         |
| 65  | Audit log browser                              | E9           | done   | 10, 19     |
| 66  | Erase a Registration                           | E9           | done   | 12, 45     |
| 67  | TOTP for admins and enforcement                | E1           | done   | 18, 21     |
| 68  | Bounce and complaint handling                  | E3           | done   | 16, 42     |
| 69  | Readable audit log                             | E9           | done   | 10, 65     |

## Redesign follow-up - API for the new UI (stage 1b)

The redesign canvas ("Campie - návrhy designu") is implemented frontend-first; these issues add what its screens need from the API. Where the canvas and the spec disagree, the spec wins.

| #   | Issue                                                               | Episode | Status | Blocked by         |
| --- | ------------------------------------------------------------------- | ------- | ------ | ------------------ |
| 71  | Admin names                                                         | E1      | done   | 20, 63, 69, 70     |
| 72  | Account self-service: name, email, password and TOTP                | E1      | done   | 67, 70, 71         |
| 73  | Registration list signals and admin home                            | E6      | done   | 43, 44, 55, 58, 61 |
| 74  | Price preview for a new admin Registration                          | E6      | done   | 38, 44             |
| 75  | Camp description and photo                                          | E2      | done   | 12, 24, 33         |
| 76  | Camp-wide Consent and document progress, test email                 | E2      | done   | 32, 55, 58, 59     |
| 77  | Public pages: Camp summaries, Deposit, contact and Sibling discount | E3      | done   | 27, 33, 34         |
| 78  | Payment details and Přihláška after submission                      | E3      | done   | 36, 40, 49         |
| 79  | Portal: guardian name and confirmed email                           | E5      | done   | 39, 41, 71         |
| 80  | Console signup date, weekly mail stats and subdomain check          | E1      | done   | 17, 21, 22, 68     |

## Invoice requests (stage 1a, before registration opens)

A guardian asks for part of the price to be invoiced to a company; the camp invoices in its own program and uploads the invoices.

| #   | Issue                                    | Episode | Status | Blocked by |
| --- | ---------------------------------------- | ------- | ------ | ---------- |
| 81  | Invoice request and payment shares       | E4      | done   | 49, 50, 78 |
| 82  | Admin Invoice requests and invoice files | E6      | done   | 81         |

## Support access follow-up (stage 1b)

| #   | Issue                                               | Episode  | Status      | Blocked by |
| --- | --------------------------------------------------- | -------- | ----------- | ---------- |
| 83  | Support access: switching Organisations and leaving | E9 Trust | in-progress | 63         |

## First setup (stage 1b)

| #   | Issue                         | Episode       | Status      | Blocked by     |
| --- | ----------------------------- | ------------- | ----------- | -------------- |
| 84  | Setup steps on the admin home | E2 Camp setup | in-progress | 23, 25, 30, 73 |

## Website starter kit (outside the stages)

A free starter kit for camp organisers on the marketing website (`apps/web`): guides to what the law asks of a children's camp, every statement with its source, and document templates an organiser adapts in the browser. It brings organisers from search and shows what Campie replaces. It touches nothing of the platform and blocks no stage.

| #   | Issue                                                 | Episode         | Status          | Blocked by |
| --- | ----------------------------------------------------- | --------------- | --------------- | ---------- |
| 85  | Content model, sources and guide texts                | W1 Starter kit  | in-progress     | -          |
| 86  | Guide pages, hub and SEO plumbing                     | W1              | in-progress     | 85         |
| 87  | Document templates, their pages and static PDFs       | W1              | in-progress     | 86         |
| 88  | Configurator                                          | W1              | in-progress     | 87         |
| 89  | Texts of the four document templates                  | W1              | in-progress     | 85         |
| 90  | Legal review and launch checklist                     | W1              | ready-for-human | 86, 87, 88 |
| 91  | More document templates                               | W1              | needs-triage    | 88         |
| 92  | "What applies to my camp" and the deadline calculator | W1              | needs-triage    | 86         |
| 93  | Keeping it current, and getting it found              | W1              | needs-triage    | 90         |
| 94  | One header, section bar, footer, links between parts  | W2 Kit redesign | in-progress     | 86         |
| 95  | The hub as designed, with the deadline calculator     | W2              | in-progress     | 94, 96     |
| 96  | Claim row, guide page and the list of templates       | W2              | in-progress     | 86         |
| 97  | Template page and configurator as designed            | W2              | in-progress     | 94, 96     |
| 98  | The page Weby pro tábory with its form                | W2              | in-progress     | -          |

## Stage 2 - UI restyle, Setup Wizard, Health record, Generated documents and Messages

### Foundations, UI restyle and Setup Wizard

| #   | Issue                                                                              | Episode        | Status | Blocked by |
| --- | ---------------------------------------------------------------------------------- | -------------- | ------ | ---------- |
| 99  | Specialist access: Selected Turnus, scoped support access and Health documents     | E9 Trust       | done   | 63         |
| 100 | App-wide UI restyle and sidebar Turnus navigation                                  | E17 UI Restyle | done   | 99         |
| 122 | Guardian portal restyle and Camp-time layout                                       | E17 UI Restyle | done   | 100        |
| 101 | Camp Setup Wizard (Wave 1: launch registrations)                                   | E2 Camp setup  | done   | 100        |
| 102 | Camp Setup Wizard (Wave 2: seasonal checklist, module activation and role presets) | E2 Camp setup  | done   | 101        |

### E10 Health record - "health records configured, filled and triaged safely"

| #   | Issue                                                                           | Episode    | Status | Blocked by           |
| --- | ------------------------------------------------------------------------------- | ---------- | ------ | -------------------- |
| 103 | Health record: schema, standard field catalogue and Camp configuration          | E10 Health | done   | 28, 30, 99           |
| 104 | Health record: Guardian portal fill, medications, attachments and lock          | E10 Health | done   | 12, 40, 59, 103, 122 |
| 105 | Health record: `/platform/zdravotnik` workspace, review, paper handover, reopen | E10 Health | done   | 99, 104              |

### E11 Generated documents and messages - "documents pre-filled and Turnus reached"

| #   | Issue                                                                    | Episode       | Status | Blocked by          |
| --- | ------------------------------------------------------------------------ | ------------- | ------ | ------------------- |
| 106 | Generated documents: async PDF job pipeline, Posudek and Bezinfekčnost   | E11 Documents | done   | 15, 56, 57, 99, 122 |
| 107 | Generated documents: Potvrzení o přihlášení and admin Potvrzení o účasti | E11 Documents | done   | 38, 81, 82, 106     |
| 108 | Free-form Turnus messages and per-Organisation bulk mail throttling      | E11 Documents | done   | 16, 42, 68, 104     |

## Stage 3 - camp-time operations and Táborová pošta

### E12 Oddíly & E13 Vedoucí

| #   | Issue                                                                           | Episode     | Status | Blocked by       |
| --- | ------------------------------------------------------------------------------- | ----------- | ------ | ---------------- |
| 109 | Oddíly: model, board API and Friend preferences                                 | E12 Oddíly  | done   | 42, 99           |
| 110 | Oddíly: board UI with desktop/tablet drag-and-drop and phone pickers            | E12 Oddíly  | done   | 100, 108, 109    |
| 111 | Vedoucí: Camp roster, Turnus & Oddíl assignment, 2027 výpis check and documents | E13 Vedoucí | done   | 12, 99, 100, 109 |
| 112 | Vedoucí: Excel export with výpis compliance and opt-in rodné číslo              | E13 Vedoucí | done   | 46, 111          |

### E14 Camp health log & E15 Printouts

| #   | Issue                                                                            | Episode        | Status | Blocked by             |
| --- | -------------------------------------------------------------------------------- | -------------- | ------ | ---------------------- |
| 113 | Camp health log: append-only Health incidents, Ticks and Guardian portal sharing | E14 Health log | done   | 105, 122               |
| 114 | Camp health log: mobile zdravotník UI and thumb-friendly SVG Tick map            | E14 Health log | done   | 109, 113               |
| 115 | Printouts: Nástupní listina, Nesouhlasy, Oddíly and Karta oddílu                 | E15 Printouts  | done   | 55, 104, 106, 109, 111 |
| 116 | Printouts: clinical PDFs (health summaries, meds, log, ticks) and staff sheet    | E15 Printouts  | done   | 111, 113, 115          |

### E16 Táborová pošta (Camp letters)

| #   | Issue                                                                          | Episode   | Status | Blocked by    |
| --- | ------------------------------------------------------------------------------ | --------- | ------ | ------------- |
| 117 | Táborová pošta: encrypted letters, target-day quota, portal UI and share links | E16 Pošta | done   | 12, 40, 122   |
| 118 | Táborová pošta: admin moderation cockpit and 2x A5 duplex stationery PDF       | E16 Pošta | done   | 106, 109, 117 |

## After the season

| #   | Issue                                                                            | Episode         | Status | Blocked by                 |
| --- | -------------------------------------------------------------------------------- | --------------- | ------ | -------------------------- |
| 119 | Post-Turnus cleanup (6-month retention, immediate scan/letter cleanup, reminder) | E18 Post-season | done   | 11, 58, 105, 111, 113, 117 |
| 120 | Owner's full Organisation export (step-up auth, streamed encrypted ZIP, 1h TTL)  | E18 Post-season | done   | 12, 67, 105, 111, 113, 117 |
| 121 | Platform usage counts in Operator console                                        | E18 Post-season | done   | 11, 21                     |

## Pre-production legal and compliance (before Stage 2 & 3 launch)

| #   | Issue                                                                            | Episode  | Status          | Blocked by                           |
| --- | -------------------------------------------------------------------------------- | -------- | --------------- | ------------------------------------ |
| 123 | Update DPA, privacy notices and data page for Health, Vedoucí and Táborová pošta | E9 Trust | ready-for-human | 47, 99, 103, 111, 113, 117, 119, 120 |

## External registration API (stage 1b)

Dedicated, versioned, server-to-server `/v1` registration API on `api.<PLATFORM_DOMAIN>` authenticated by Owner-managed **API keys** so external camp websites (starting with Tábor Domino) can build dynamic forms and complete registrations and card payments on their own domain (ADR-0006).

| #   | Issue                                                                                              | Episode          | Status | Blocked by                  |
| --- | -------------------------------------------------------------------------------------------------- | ---------------- | ------ | --------------------------- |
| 124 | API keys: data model, Bearer auth, proxy routing and Owner UI                                      | E19 External API | done   | 10, 14, 19, 22, 23          |
| 125 | External registration API v1: resolved form schema, Turnusy, pricing, submission and card payments | E19 External API | done   | 27, 30, 35, 36, 49, 81, 124 |
| 126 | External API v1: OpenAPI 3.1 generator, Swagger UI and CI compatibility guard                      | E19 External API | done   | 125                         |

## Outbound webhooks (stage 1b)

Organisation-scoped, Owner-managed **Webhooks** (with opt-in `allowWebhooks` Support access) pushing Standard Webhooks HMAC-signed operational events asynchronously to external HTTPS endpoints (such as n8n) with selectable payload levels (`minimal`, `standard`, opt-in `full`), optional short-lived download URLs, live JSON/TypeScript previews, interactive Test webhook, 14-day Delivery logs, permanent Audit entries, and OpenAPI 3.1 `webhooks` docs (ADR-0007).

| #   | Issue                                                                             | Episode      | Status | Blocked by                                |
| --- | --------------------------------------------------------------------------------- | ------------ | ------ | ----------------------------------------- |
| 127 | Webhooks: versioned event schemas, data model, support access and management API  | E20 Webhooks | done   | 10, 14, 19, 23, 63, 99, 124               |
| 128 | Webhooks: WebhookSender port, SSRF IP-pinning, signing and BullMQ delivery engine | E20 Webhooks | done   | 11, 12, 16, 22, 127                       |
| 129 | Webhooks: 15 domain event emitters, payload assemblers and Erasure handling       | E20 Webhooks | done   | 38, 44, 45, 54, 58, 66, 82, 105, 117, 128 |
| 130 | Webhooks: Owner & support UI, live JSON/TypeScript preview, Test and Delivery log | E20 Webhooks | done   | 128, 129                                  |
| 131 | Webhooks: OpenAPI 3.1 webhooks spec, Swagger UI docs and CI compatibility guard   | E20 Webhooks | done   | 126, 129                                  |

## Non-code dependencies (start now)

- Pilot camps paper exercise - blocks freezing 26; the field catalogue (29) shipped as a draft on 2026-11-08 that the pilot camp (Šťastné a veselé tábory) adjusts before it is frozen.
- Legal texts (terms, data processing agreement) - block approving the first Organisation (21); v1.0 shipped without a lawyer (47), and Stage 2 & 3 updates for GDPR Art. 9/10 and Táborová pošta are tracked in 123.
- Starter Consent licence: confirmed 2026-11-08, recorded in issue 52.
- Product name and domain: decided - Campie, `campie.cz`, repository `cz.campie.app`. Mail domain warm-up and DKIM before the first pilot approval.
- Contribution policy.
- Backend hosting decision - must allow the same-origin proxy (ADR-0001); blocks production, not development.

## Critical path for 1a

01 → 02 → 05 → 07 → 08 → 14 → 17 → 19 → 24 → 25 → 30 → 34 → 35 → 38/39 → 40. Pure modules 26 and 28 and the frontend scaffold 13 run in parallel from 02.
