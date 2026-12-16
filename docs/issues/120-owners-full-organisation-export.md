# 120 - Owner's full Organisation export (step-up auth, streamed encrypted ZIP, 1h TTL)

Status: done
Stage: After the season
Episode: E18 Post-season
Blocked by: 12, 67, 105, 111, 113, 117
Stories: 34

## What to build

Build the Owner's full Organisation export (for leaving the platform or keeping a complete local archive), hardened with step-up authentication, Owner security notification, streamed encrypted ZIP storage, and short 1-hour expiry:

1. **Streaming encrypted ZIP support & `bigint` file sizes (`packages/schema/src/files/`, `apps/api/src/db/files/`, `apps/api/src/core/files/`).**
   - Migrate `files.size` from `integer` (which overflows at ~2.14 GB) to **`bigint`** (mode `'number'` or validated safe integer).
   - Add `'application/zip'` to `FILE_CONTENT_TYPES` (used only internally for full exports, never Guardian uploads).
   - Add `FileService.storeStream` (streaming encrypted 64 KiB AES-256-GCM segments from a readable stream / temp file to storage with raised `maxBytes`, e.g. 2 GiB, cleaning up temp files on completion/error) so archiving an entire Organisation never buffers the whole ZIP in Node RAM (`Buffer.concat`).
2. **Step-up authentication & security alert (`apps/api/src/modules/organisations/full-export/`, `@Requires('owner')`).**
   - `POST /organisation/full-export`:
     - Requires fresh **step-up verification** in the request body: a valid **TOTP code** when the requesting Owner has TOTP enabled, or **current password** re-entry when TOTP is not enabled (401/403 on mismatch, rate-limited).
     - Immediately sends a security alert email (`'auth'` stream) to **all Owners** of the Organisation naming who requested the full export and when.
     - Writes an audit entry (`organisation.full_export.create`, flagged sensitive).
   - Table `organisation_full_exports` (RLS): `id` (UUIDv7), `organisation_id`, `requested_by_admin_id`, `status` (`'pending' | 'ready' | 'failed' | 'expired'`), `file_id` (FK -> `files` nullable), `size_bytes` (`bigint` nullable), `created_at`, `completed_at`, `expires_at` (`completedAt + 1 hour`).
3. **Async archive builder job (batched transactions for Neon!).**
   - **Short batched DB reads**: Never hold one giant PostgreSQL/Neon transaction open for the entire multi-minute ZIP build! Run short RLS-scoped unit-of-work reads per Camp/Turnus to gather rows and decrypt files sequentially into a temp-file-backed `archiver` stream, then call `FileService.storeStream` and update `organisation_full_exports` to `'ready'`.
   - Contents:
     - Top-level Excel workbooks (omitting empty/unused modules): `ucastnici.xlsx` (all Camps/Turnusy, decrypted standard + custom + health fields), `platby.xlsx` (full ledger + Invoice requests), `zdravotni-listy.xlsx`, `zdravotni-denik.xlsx` (including revisions & Ticks), `vedouci.xlsx` (including _výpis_ verification & decrypted `rodné číslo`), `audit-log.xlsx`.
     - Decrypted file folders (sanitized filenames with deterministic `_2`, `_3` collision suffixes):
       - `tabory/{camp-slug}/{turnus-name}/{Prijmeni_Jmeno}/` (Přihláška, signed Consents, Guardian uploads, Internal documents, Health attachments, Invoice files, Camp letters + back photos).
       - `vedouci/{camp-slug}/{Prijmeni_Jmeno}/` (Leader documents + _výpis_ scans).
   - Encrypts the finished ZIP with the Organisation's data key via `FileService.storeStream` (never public S3!).
   - `GET /organisation/full-export/:id` refuses downloads strictly past `expires_at` (**1 hour**); hourly `housekeeping.organisation` sweeps and deletes expired ZIP files from storage (within at most 2 hours).
4. **Admin UI (`Organizace -> Nastavení`, Owner only).**
   - Clear `"Stáhnout všechna data organizace"` card explaining upfront: step-up verification required, all Owners receive an email notification, and the download link expires after **1 hour**.

## Acceptance criteria

- [x] Non-Owner admin receives 403; Owner with wrong password or wrong TOTP code receives 403 and no job starts.
- [x] Valid step-up request emails every Owner of the Organisation, audits `organisation.full_export.create`, and produces a valid decrypted ZIP containing the expected Excel workbooks and decrypted files across Camps, Health records, Camp health log, Invoice files, Camp letters and Vedoucí.
- [x] Stored ZIP object in `FileStorage` is encrypted ciphertext (not readable plaintext ZIP) and is deleted by housekeeping after 1 hour (clock-tested).
- [x] Tenant isolation: Organisation A's export never contains Organisation B's rows or files, and Organisation B cannot poll or download Organisation A's export.

## Notes

- Spec sections: Export; Encryption; Files.
- Port from Domino (ZIP folder/collision conventions only; Campie streams instead of `Buffer.concat`, encrypts at rest instead of public S3, includes Excel + health + invoices + vedouci + letters, and expires in 1 hour): `apps/api/src/participant-export/services/participant-export-process.service.ts`.

## Comments

### 2026-12-16 - Shipped

- Migrated `files.size` to `bigint`, added `application/zip` to internal `FILE_CONTENT_TYPES` (still excluded from `UPLOAD_CONTENT_TYPES`), and added `FileService.storeStream` plus `FileService.storeFromFile` with exact `encryptedStreamLength` calculation so up to 2 GiB ZIP archives stream-encrypt directly from disk to storage without buffering in RAM, writing a second temp copy, or holding a DB transaction open.
- Added RLS table `organisation_full_exports`, `@Requires('owner')` endpoints (`POST/GET /organisation/full-export`, `GET /organisation/full-export/:exportId`), fresh step-up verification (single-use TOTP via `TotpService.verifyFreshCode` or password via `LoginService.confirmPassword`, rate-limited), `auth`-stream security alerts to all Owners (`ignoreSuspension: true`), audit entry (`organisation.full_export.create`), and hourly housekeeping cleanup with strict 1-hour expiry enforcement.
- Added `ManualUnitOfWorkJobHandler` for Neon-safe short batched DB reads per Camp/Turnus/finance/audit log, streaming decrypted files into a temp-file-backed `archiver` ZIP with live 2 GiB `sizeGuard`, deterministic path sanitization and `_2`/`_3` collision handling, `chybejici-soubory.txt` manifest for missing stored objects, and fatal failure on corrupt ciphertext.
- Review hardening fixes: moved ZIP encryption and upload outside any DB transaction, fixed unhandled promise rejection and hang risks on stream errors, capped job retries at `attempts: 1`, serialized starts with `pg_advisory_xact_lock` + 409 `full_export_in_progress`, wired `ErasureService.erase` to immediately expire active full exports and remove their ZIPs, cleaned up the audit entry shape, and corrected Czech UI/email copy.
- Added Owner-only `"Stáhnout všechna data organizace"` section and step-up dialog in `Organizace -> Nastavení`. Note: `ALTER TABLE files ALTER COLUMN size TYPE bigint` acquires an exclusive lock during migration while rewriting the `files` table.
