# 123 - Update DPA, privacy notices and data page for Health, Vedoucí and Táborová pošta

Status: ready-for-human
Owner: Platform operator and legal counsel (human legal and compliance task)
Priority: High (blocks production launch of Stage 2 and Stage 3)
Stage: Pre-production (Stage 2 & 3)
Episode: E9 Trust
Blocked by: 47, 99, 103, 111, 113, 117, 119, 120
Stories: -

## What to do

Legal texts v1.0 (effective 2026-11-11, shipped without a lawyer in `#47`) were written for Stage 1a/1b and explicitly state that Campie does not yet collect `rodné číslo` or health data, that Post-Turnus cleanup arrives in autumn 2027, that support access sees health data unconditionally, and that cookies are used only for admin and Guardian logins.

Stage 2, Stage 3 and After-the-season features (`#99`–`#122`) are now implemented in code. Before deploying them to production Organisations, the Platform operator and legal counsel must review and update the DPA, Terms of Service, Privacy Policy, Data & processors page, and marketing security copy, bump `CURRENT_LEGAL_VERSIONS`, and give existing Organisations the contractually required 30-day advance notice.

## Legal and compliance checklist

### 1. GDPR Art. 9 — Special category health data

- [ ] **Digital Health record (_Zdravotní list_, `#103`–`#105`)**: Cover Camp-configured health questionnaires, medications, medical attachments, paper handover mode, Guardian edit lock at `Turnus.startDate` 00:00 Europe/Prague, per-Organisation AES-256-GCM encryption at rest, `health: read`/`write` permission isolation, and `health*` audit logging.
- [ ] **Legal basis beyond statutory minimums**: Confirm with legal counsel which Art. 9(2) GDPR exception Organisations rely on for custom/non-statutory Health record fields (e.g., dietary/medical notes beyond zákon č. 258/2000 Sb.) and whether explicit consent or controller-side notice wording is required (align with open question #1 in `#90` and `docs/spec.md` § Non-code dependencies).
- [ ] **Camp health log (_Zdravotnický deník_, `#113`–`#114`)**: Cover append-only encrypted `Health incidents` (including encrypted revision history, soft cancellations, and optional Guardian portal visibility) and `Ticks` (front/back body map, never shown in the Guardian portal).
- [ ] **Health-flagged Document types and clinical PDFs (`#99`, `#106`, `#116`)**: Cover `document_types.health = true` (download gated to `health: read`, audited under `health_document.*`), generated _Posudek_ and _Bezinfekčnost_ PDFs, and expiring encrypted clinical `Printouts`.
- [ ] **Statutory 6-month retention and cleanup (`#119`)**: Reflect § 11 odst. 1 písm. e) zákona č. 258/2000 Sb. (6-month retention of health documentation after `Turnus.endDate`), Owner-only Post-Turnus cleanup (including `SECURITY DEFINER` deletion of append-only clinical tables via `cleanup_turnus_protected()`), and the automated 6-month Owner reminder email.
- [ ] **DPO threshold review (carried over from `#47`)**: Assess with legal counsel whether appointing a Data Protection Officer (Art. 37 GDPR) becomes mandatory for the Platform operator once multiple Organisations process Art. 9 health data at scale.

### 2. GDPR Art. 10 — Criminal convictions and offences data

- [ ] **Vedoucí 2027 _výpis z rejstříku trestů pro práci s dětmi_ (`#111`–`#112`)**: Cover per-Turnus verification under § 10 odst. 4 zákona č. 258/2000 Sb. (`vypis_status`, `vypis_issue_date`, `vypis_checked_at`, `vypis_checked_by_admin_id`, pedagogical/health worker exemption, 3-month validity anchored to `Turnus.startDate`) and KHS inspection Excel exports (`#112`).
- [ ] **Optional scanned _výpis_ retention and deletion (`#111`, `#119`)**: Confirm GDPR Art. 10 compliance for optional encrypted scan storage (`vypis_file_id`, isolated per-Turnus copy), immediate post-Turnus scan cleanup (`vedouci_vypis_scans`, preserving verification metadata while deleting the stored file), and whether the DPA/Terms should instruct Organisations to prefer metadata-only recording or delete scans immediately after the Turnus (align with open question #3 in `#90`).
- [ ] **Additional Vedoucí personal data**: Document Vedoucí as a category of data subjects, including optional encrypted `rodné číslo` (opt-in audited export) and encrypted `Leader documents`.

### 3. Táborová pošta (Camp letters) and cookie notice

- [ ] **Third-party share-link writers (`#117`–`#118`)**: Document revocable, child-scoped relative/grandparent share links (`/posta/$token`, auto-expiring after `Turnus.endDate`, zero access to finances, Consents or health data), encrypted letter payloads and EXIF-stripped back-side photos, admin-only writer email visibility (never printed on 2-up A5 stationery), and immediate post-Turnus `camp_letters` cleanup (`#119`).
- [ ] **`__Host-camp_letter_writer` cookie notice**: Update cookie disclosures on `/zpracovani-dat` and `/ochrana-udaju` to document the strictly necessary `__Host-camp_letter_writer` cookie (`HttpOnly`, `Secure`, `SameSite=Lax`, defined in `apps/api/src/modules/camp-letters/camp-letter-crypto.ts`), used on `/posta/$token` solely to scope a share-link writer's view/edit rights to their own letters without requiring a consent banner.

### 3b. Outbound Webhooks (Owner-configured third-party recipients, `#127`-`#131`)

- [ ] **Controller-directed external transfer**: Document in the DPA, Terms of Service and `/zpracovani-dat` that Owners may configure outbound **Webhooks** (including opt-in `full` payloads with `rodné číslo`/health data and optional 15-minute signed download URLs), that Campie sends those payloads strictly on the Organisation's instruction, and that **once a Webhook is sent, the transmitted data leaves Campie's infrastructure and is no longer under Campie's protection** (the Organisation is solely responsible for the recipient endpoint's security and GDPR compliance).
- [ ] **Scoped Support access for Webhooks**: Reflect the unchecked-by-default `support_grants.allow_webhooks` option (and that enabling `full` payloads under a support grant additionally requires `Health` access) in the DPA, Terms and Data page.

### 4. Exact documents and files to update

- [ ] **DPA (`/zpracovatelska-smlouva`)** — `apps/app/src/locales/cs/legal.json` (`dataProcessingAgreement`):
  - Update _Předmět, povaha a účel zpracování_ to include Health record, Camp health log, Oddíly, Vedoucí, generated documents/Printouts, Táborová pošta, Post-Turnus cleanup, and Owner's full Organisation export (step-up auth, streamed encrypted ZIP, 1-hour TTL).
  - Update _Kategorie subjektů údajů a osobních údajů_ to include Vedoucí, Táborová pošta share-link writers, GDPR Art. 9 health data, and GDPR Art. 10 _výpis_ verification metadata/scans.
  - Update _Zabezpečení_ and _Přístup zpracovatele k datům_: remove future-tense phrasing for `rodné číslo` and health data; list all encrypted data (Health records, Camp health log, Vedoucí `rodné číslo`/`výpis` scans/Leader documents, Camp letters + photos, full-export ZIPs, outbound Webhook signing secrets and write-only custom headers); update support access wording to reflect scoped `support_grants.areas` (`#99`, `health` excluded by default unless explicitly granted by an Owner) and `support_grants.allow_webhooks` (`#127`).
  - Update _Doba zpracování_ and _Ukončení a výmaz_ to cover Post-Turnus cleanup (immediate vs 6-month statutory), 1-hour expiry of full Organisation export archives, and 14-day retention of metadata-only Webhook delivery logs (vs permanent `webhook.*` Audit entries).
- [ ] **Data and processors page (`/zpracovani-dat`)** — `apps/app/src/locales/cs/legal.json` (`dataPage`, `processors`):
  - Replace the outdated sentence stating Campie does not yet collect `rodné číslo` or health data (`dataPage.sections[0]`).
  - Update _Kdo k datům má přístup_ to reflect scoped support access (`support_grants.areas` and `support_grants.allow_webhooks`, `health` and `allowWebhooks` unchecked by default), `health`-flagged Document types, and controller-directed outbound Webhooks (clarifying data leaves Campie's protection once delivered to the Organisation's endpoint).
  - Add `__Host-camp_letter_writer` to _Cookies a měření_.
  - Verify `processors.rows` (Hetzner Online + Dokploy/Gotenberg, Neon, Tigris, Resend, Sentry, Comgate): confirm no new sub-processors were added, update Neon and Tigris `data` descriptions to cover Health records, Camp health log, Vedoucí, Camp letters and encrypted full-export ZIPs, and verify Sentry EU configuration and PII scrubbing status (carried over from `#47`).
- [ ] **Terms of Service (`Obchodní podmínky`, `/podminky`)** — `apps/app/src/locales/cs/legal.json` (`terms`):
  - Update _Popis služby_ for Stage 2/3 and Post-season capabilities.
  - Update _Povinnosti organizace_ to clarify controller responsibilities for Art. 9/10 legal bases, Vedoucí _výpis_ retention, GDPR Art. 13/14 information notices to Guardians, Vedoucí and Táborová pošta writers, and security/GDPR compliance of any external endpoint configured for outbound Webhooks.
  - Update _Přístup provozovatele k datům organizace_ to reflect scoped support access (`support_grants.areas` and `support_grants.allow_webhooks`).
  - Complete lawyer review of the liability cap and termination clauses noted in `#47`.
- [ ] **Privacy Policy (`Zásady ochrany osobních údajů`, `/ochrana-udaju`)** — `apps/app/src/locales/cs/legal.json` (`privacy`):
  - Update _Cookies_ to include `__Host-camp_letter_writer` alongside admin/Guardian login cookies.
  - Clarify in _Na co se tyto zásady nevztahují_ that Organisations are controllers not only for Registrations, but also for Health records, Camp health logs, Vedoucí records and Táborová pošta letters.
  - Confirm sub-processor references and DPO statement match `/zpracovani-dat` and the DPA.
- [ ] **Marketing website (`apps/web`)**:
  - Update `apps/web/src/content/security.ts` (replace future-tense statements for health questionnaire encryption and autumn 2027 Post-Turnus cleanup, align support-access wording with scoped grants including `allowWebhooks`, and note controller-directed outbound Webhooks).
  - Review `apps/web/src/content/home.ts` and `apps/web/src/content/features.ts` so roadmap/security claims match published production capabilities.
- [ ] **Version bump and Organisation notification**:
  - Bump `CURRENT_LEGAL_VERSIONS` in `packages/schema/src/organisations/legal-document/legal-document.resource.ts` (`terms` and `data_processing_agreement`, currently `'1.0'`) and update effective dates in `apps/app/src/locales/cs/legal.json`.
  - Per Terms § 12 (_Změny podmínek_), DPA § 7 (_Další zpracovatelé_) and DPA § 14 (_Závěrečná ustanovení_), email Owners of all existing Organisations **at least 30 days before** the new version (or any sub-processor change) takes effect, and record acceptance / transition for pilot Organisations.

## Acceptance criteria

- [ ] Legal counsel has reviewed the updated DPA, Terms of Service, Privacy Policy and Data & processors page for GDPR Art. 9 (Health record, Camp health log, health-flagged Documents, 6-month retention under § 11 zák. č. 258/2000 Sb.), GDPR Art. 10 (Vedoucí 2027 _výpis_ metadata and optional scans under § 10 odst. 4 zák. č. 258/2000 Sb.), Táborová pošta (`__Host-camp_letter_writer` cookie and share-link writers), and controller-directed outbound Webhooks (including opt-in `full` payloads, 15-minute signed download URLs and `allow_webhooks` support access).
- [ ] All outdated v1.0 statements in `apps/app/src/locales/cs/legal.json` and `apps/web/src/content/security.ts` (uncollected health/`rodné číslo` data, unconditional health support access, login-only cookies, future Post-Turnus cleanup) are updated and verified against the implemented codebase.
- [ ] Sub-processor list in `processors.rows` matches production adapters and regions (including Sentry EU PII-scrubbing verification from `#47`).
- [ ] `CURRENT_LEGAL_VERSIONS` in `packages/schema/src/organisations/legal-document/legal-document.resource.ts` is bumped with matching effective dates in `apps/app/src/locales/cs/legal.json`, and existing Organisation Owners have received the required 30-day advance notice email prior to production activation of Stage 2 and Stage 3.

## Notes

- Spec reference: `docs/spec.md` § Dependencies that are not code (Legal texts), § Encryption, § Post-Turnus cleanup, § Vedoucí, § Táborová pošta.
- Related issues: `#47` (v1.0 publication and open legal items), `#90` (Starter kit legal review, open questions #1 and #3), `#99` (scoped support access and health documents), `#103`–`#105` (Health record), `#111`–`#112` (Vedoucí and 2027 _výpis_), `#113`–`#114` (Camp health log), `#117`–`#118` (Táborová pošta), `#119` (Post-Turnus cleanup), `#120` (full Organisation export), `#127`-`#131` (Outbound Webhooks).
- **Pre-production operational reminder (`#120`)**: When deploying Stage 2/3 database migrations to production, note that `apps/api/drizzle/20261216162352_organisation-full-exports/migration.sql` runs `ALTER TABLE "files" ALTER COLUMN "size" SET DATA TYPE bigint USING "size"::bigint`, which acquires an `ACCESS EXCLUSIVE` lock while rewriting `files`. Schedule a brief maintenance window for the production migration deploy.

## Comments

2027-01-02 - **Notice for guardians (GDPR Art. 13/14), working draft 0.1.** An Organisation without a document of its own can confirm the platform's notice on the personal data declaration; it is public at `/{camp-slug}/osobni-udaje` once the form is published, and linked from the first step of the form, the declaration, the confirmation email, the portal and `/v1`. Counsel has yet to fill in the legal basis for health data beyond the statutory documents, the Art. 9(2) exception for those documents, and whether filling in the optional rodné číslo is consent enough (the marked places in `apps/app/src/locales/cs/privacy-notice.json`), and to confirm the three-year retention. Until then production refuses the notice: a final text gets a new version in `PRIVACY_NOTICE_VERSIONS` that is not listed as a draft. The platform reminds Owners of cleanup after six months, not after three years.
