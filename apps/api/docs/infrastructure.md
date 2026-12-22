# Core infrastructure (Encryption, Audit, Jobs, Files)

## Encryption

- Each Organisation's data key is created with it (`OrganisationService.create`) and stored in `organisation_keys`, wrapped by the `KeyProvider` master key and bound to the Organisation. The API may delete that row, which destroys every encrypted value of the Organisation, but never update it.
- `EncryptionService.cipher()` returns an `OrganisationCipher` for the current unit of work's Organisation. Get it once per unit of work, not per value; it holds the key in memory, so a stream keeps working after the unit of work ends.
- Encrypted columns are `encrypted()` from `db/helpers/encrypted.ts`, typed `Encrypted`, which only `cipher.encrypt()` produces. Never filter, sort or index them.
- Files go through `cipher.encryptStream()` and `cipher.decryptStream()`: authenticated segments, so a download only ever emits verified plaintext. Every stored value starts with its scheme version.

## Audit

- Every change, every view of health data and every export with sensitive columns calls `AuditService.record(actor, { action, target, change })` inside the unit of work of the change, so the entry commits or rolls back with it. Pass `change: { before, after }` with the rows (`null` for a created or removed one); a view or an export has none.
- The entry keeps old and new values of plain fields and only the names of encrypted ones: any byte value is treated as encrypted, and counts as changed whenever its ciphertext differs, so re-encrypt only values that changed.
- `audit_entries` is append-only: the application role may insert and read but not update, delete or truncate. Actor identity, IP address and changes are nullable so erasure can scrub an entry without removing it.
- The `Actor` (kind, identity, IP address; `system` has neither) is passed explicitly by the caller; services need it for permission checks anyway.
- What happens above any one Organisation (the operator console's approvals, rejections, subdomain changes and suspensions, the operator command line) goes to the platform's log with `AuditService.recordForPlatform(actor, event)`: `platform_audit_entries`, append-only too, a platform table, since a rejected Organisation's own log is deleted with it.

## Jobs

- Mail, PDFs and exports run as jobs from the Redis queue (BullMQ), so a request never waits for them. BullMQ is used directly in `core/jobs/`, not behind a port: Redis runs for real in every environment, tests included. Declare one with `defineJob({ name, scope, payload })` next to the code that enqueues it, and handle it with an `@Injectable()` provider extending `JobHandler<typeof job>`, registered in its feature module; the runner finds every handler when the app starts.
- `JobQueue.enqueue(job, payload)` is called inside a unit of work and sends the job once it commits, all of a unit of work's jobs in one `addBulk` (`unitOfWork.gatherAfterCommit`); a rollback sends nothing. An Organisation job takes the unit of work's Organisation and throws outside one; a job with `scope: 'platform'` (notifying the Platform operator) carries none. A send that fails or waits for Redis longer than 2 s is logged, never thrown: the change is committed by then.
- The runner re-enters a unit of work from the job: its Organisation's, or a platform one. A job without an Organisation and a malformed payload fail at once, without retries; a job no handler knows is retried, since another version of the app may know it.
- The handler runs inside that unit of work and commits with it; a throw rolls back and retries: 8 attempts, the delay doubling from 30 s. The last failure stays in the queue's failed set for 30 days and is logged as an error, earlier ones as warnings. Effects outside the database (a sent mail) repeat on a retry, so make them safe to repeat.
- Payloads are ids in JSON, never personal data: Redis is outside the encryption and erasure.
- A recurring platform job is `defineRecurringJob({ name, everyMs })`; the worker schedules each one when it starts, and a test adds a due run with `jobs().due(job)`. To reach every Organisation it enqueues an Organisation job per Organisation (`JobQueue.enqueueForEach`), each running in its own context, as the hourly housekeeping (`modules/housekeeping/`) does.
- A job whose failure nobody else would notice (a generated PDF) declares `alertWhenFailed: true`: when its last attempt fails, or it fails at once for a malformed envelope or payload, the Platform operator is emailed its name and ids, at most once per job kind an hour. A field added to a payload has a default, or a job queued by the previous version fails as malformed.
- `JOB_WORKER=auto` runs jobs in the API process (production requires it); `manual` leaves them queued for a test to drain.

## Files

- Every file goes through `FileService` (`core/files/`), inside the unit of work of the record that owns it. A feature keeps the file id on its own record and does its own permission check and audit entry; the file service checks neither.
- Uploads: `@UseGuards(FileUploadGuard)` and `@UploadedFile() upload: FileUpload` on the route (one multipart field `file`, at most `MAX_FILE_BYTES`; its contract says `upload: true`), then `files.store(upload, limits?)`, where a feature narrows the types and size (a logo: `LOGO_CONTENT_TYPES`, `MAX_LOGO_BYTES`). The content decides the type (PDF, JPG, PNG, WebP) and the name's extension must agree; rejections carry a `FileErrorCode`.
- Storage holds ciphertext under `<organisation id>/<file id>`; the file's name is an encrypted column. A store whose unit of work rolls back deletes its object (`UnitOfWork.afterRollback`).
- Downloads: `files.link(fileId)` returns a `FileLink` to `/api/downloads/<token>`, valid 5 minutes, signed with a key derived from the master key. The download route opens the token's Organisation's unit of work, decrypts and streams the file inline, and aborts the response if decryption fails. Never expose a storage key or hand out storage URLs.
- Logos and Camp photos are the only files served without a link: `/api/logos/<file id>` and `/api/camp-photos/<file id>` on the Organisation's subdomain (`publicLogoUrl`, `publicCampPhotoUrl`), only for the current logo of the Organisation or one of its Camps and the current photo of one of its Camps, cached for good since a new image gets a new id. A Camp's own accent colour and logo fall back to its Organisation's (`effectiveBranding`).
- An image published to everyone is stored with `stripMetadata` (`LOGO_LIMITS`, `CAMP_PHOTO_LIMITS`): `image-metadata.ts` rewrites it with only what draws it (no Exif, XMP, comments, thumbnails or anything after its end; a JPEG keeps its orientation, every format its colour profile) and refuses one not built like its type: a part of the picture that does not hold exactly what its kind holds, a picture that draws nothing, or more than 10,000 segments or chunks.
- `files.remove(fileId)` deletes the record; a job deletes the object once that commits. Delete a file through it, never by cascade from its owner's row, or the object stays in storage.
