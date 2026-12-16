# 117 - Táborová pošta: encrypted letters, target-day quota, portal UI and share links

Status: done
Stage: 3
Episode: E16 Pošta
Blocked by: 12, 40, 122
Stories: 203, 204, 205

## What to build

Build the Guardian and relative-facing side of the new **Táborová pošta** (Camp letters) module: Camp switches, encrypted storage, target-delivery-date rate limiting, portal composer with live A5 preview, and time-limited revocable share links for grandparents/relatives:

1. **Camp module switches (`@repo/schema/camps`, `camps` table).**
   - Add `'campLetters'` to `CAMP_MODULES` and expose it in `SWITCHABLE_MODULES` (with inline hint: _"Otevře se rodičům 14 dní před začátkem turnusu, výchozí limit 1 dopis na dítě a den doručení"_).
   - Add per-Camp boolean `campLettersShareLinksEnabled` (default `true` when `campLetters` is enabled) controlling whether Guardians can generate shareable links for relatives.
2. **Database schema (RLS per Organisation, `apps/api/src/db/camp-letters/`).**
   - `camp_letters`: `id` (UUIDv7), `organisation_id`, `turnus_id`, `participant_id` (FK -> `participants`), `target_delivery_date` (`date` - Europe/Prague calendar day inside `Turnus.startDate..Turnus.endDate`), `status` (`'pending' | 'printed' | 'declined'`), `writer_kind` (`'guardian' | 'access_email' | 'share_link'`), `writer_email` (lowercased text - stored for admin moderation visibility and portal login scoping, **NEVER printed on physical letters**), `share_link_id` (uuid nullable), `share_writer_token_hash` (text nullable - SHA-256 hash of per-writer httpOnly cookie token for share-link writers), `encrypted_payload` (`encrypted()` bytea sealing `{ recipientTitle, body, senderName }`), `photo_file_id` (uuid nullable FK -> `files`, encrypted via `FileService`, `JPG/PNG/WebP`, max 10 MiB), `printed_at` (timestamp nullable), `printed_by_admin_id` (uuid nullable), `declined_at` (timestamp nullable), `declined_by_admin_id` (uuid nullable), `encrypted_decline_reason` (`encrypted()` nullable), `created_at`, `updated_at`.
   - `camp_letter_share_links`: `id` (UUIDv7), `organisation_id`, `participant_id` (FK -> `participants`), `token_hash` (unique SHA-256 hash of bearer token), `created_by_email`, `revoked_at` (timestamp nullable), `created_at`.
   - Wire `camp_letters` (and `photo_file_id`) and `camp_letter_share_links` into `ErasureRepository.listFilesOf()` and `ErasureRepository.erase()`.
3. **Writing window, global rate limit & strict privacy rules.**
   - **Window**: Open strictly from **`Turnus.startDate - 14 days` 00:00 through `Turnus.endDate` 23:59:59 Europe/Prague** (for Registered, non-Cancelled Participants only). Outside this window, creation returns `403 camp_letters_closed`.
   - **Target delivery date**: Must be between `Turnus.startDate` and `Turnus.endDate` inclusive (and >= today in Prague).
   - **Global platform rate limit**: Configured via env (`CAMP_LETTERS_DAILY_LIMIT_PER_PARTICIPANT`, default `1`), enforced transactionally per `(participant_id, target_delivery_date)` counting all `pending`, `printed` and `declined` letters across ALL writers (Guardians, `access emails`, and share links). Declined letters stay counted (preventing spam retries); deleting a `pending` letter frees the slot!
   - **Strict writer isolation (closing share-link spoofing!)**:
     - For **logged-in portal users** (Guardians and `access emails`), `GET` scopes strictly by the **verified login session email** (`writer_kind IN ('guardian', 'access_email') AND writer_email = session.email`), PLUS returns an anonymous `takenDates: string[]` map (**never revealing who wrote them**).
     - For **share-link writers** (`/posta/$token`), typing an email NEVER grants read/edit/delete access to another person's letters! On `/posta/$token`, the API issues an httpOnly, Secure, SameSite=Lax per-writer cookie (`share_writer_token`), and scopes share-link reads/edits/deletes strictly by **`share_link_id` + `share_writer_token_hash`** (never by typed `writer_email`).
   - **Guardian priority against leaked share links**:
     - Revoking a share link immediately **deletes all `pending` letters created via that share link** (and their stored `photo_file_id`s), freeing those daily slots!
     - In the portal, Guardians (`registration_guardians`) see a count/list of any `pending` share-link letters scheduled for their child (by target date & status only, without necessarily exposing private text) with a 1-click **"Zrušit naplánovaný dopis přes sdílený odkaz"** button so a leaked link can NEVER lock the family out.
   - **Edit & delete own `pending` letter**: Writer can edit (`PUT`) or delete (`DELETE`, deleting `photo_file_id` via `FileService.remove()` too) their own letter **only while `status === 'pending'`**; once `printed` or `declined`, returns `409 camp_letter_locked`.
   - **Strict character & line limits** (shared pure validation in `@repo/schema/camp-letters`): `recipientTitle` max 80 chars, `body` max 1,200 chars / max 18 line breaks, `senderName` max 60 chars so every letter fits cleanly on 1x A5 landscape half-sheet without overflowing.
4. **Revocable relative / grandparent share links (`campLettersShareLinksEnabled`).**
   - Guardians (`registration_guardians`, not `access emails`) can create and revoke a child-scoped share link (`POST` / `DELETE /portal/participants/:participantId/letter-share-links`).
   - Public-on-subdomain route `/posta/$token` works **strictly during the Turnus letter window** (returns 410/closed after `Turnus.endDate` or when revoked or when Participant is Cancelled or `campLettersShareLinksEnabled === false`).
   - Shows ONLY the Camp branding, child's first name, available target delivery dates (`takenDates`), and the letter composer (requiring the relative's name + email for admin moderation visibility; rate-limited by IP to prevent abuse). Exposes **zero** payments, Consents, documents, health data, or other letters!
5. **Guardian portal UI (`/portal/$registrationId/posta` + Camp-Time Mode card) & audit.**
   - Surfaced directly in Portal Home's **"Tábor právě probíhá"** block (issue 122) with visual calendar dots per child.
   - Target-date picker pre-marks already-taken dates (_"Út 7. 7. - na tento den už dopis má"_) before typing; after 12:00 Prague shows a soft hint on today (_"Dnešní pošta už mohla být vytištěná - pro jistotu zvolte zítřek"_).
   - Live mini A5 stationery preview (stamp, postmark, remaining character/line meter, and back-side photo framing preview with automatic client-side resize/JPEG compression and EXIF orientation fix for phone photos).
   - Add audit actor kind `'share_link'` (`actorId = shareLinkId`) alongside `admin | guardian | operator | system`; target all `camp_letter.*` and `camp_letter_share_link.*` audit entries at `targetType: 'participant', targetId: participantId` (never storing `writer_email` or encrypted text in audit payloads) and ensure `erase_registration_protected()` scrubs them cleanly.

## Acceptance criteria

- [x] Writing succeeds inside `Turnus.startDate - 14 days .. Turnus.endDate` and returns 403 outside (clock-tested) or for Cancelled Participants or when `campLetters` is off.
- [x] Global rate limit (`default 1`) blocks a second letter for the same `(participantId, targetDeliveryDate)` across different Guardians, `access emails` and share links with 429/409; deleting a `pending` letter frees the slot; admin-declining a letter keeps the slot consumed.
- [x] A share-link writer who types a Guardian's email CANNOT read, edit or delete that Guardian's letters; revoking a share link deletes its `pending` letters and frees their slots; Guardians can cancel `pending` share-link letters for their child.
- [x] Guardian 1 cannot see Guardian 2's letter text, only `takenDates`; editing/deleting a `printed` or `declined` letter returns 409.
- [x] Relative share link works during the Turnus letter window with zero exposure of Registration finances/Consents/health, and fails after `Turnus.endDate`, after revocation, or when `campLettersShareLinksEnabled` is off.
- [x] All letter text and photos are stored strictly encrypted; `Erasure` deletes letters, photos, share links and scrubs all `camp_letter.*` audit entries; tenant isolation verified.

## Notes

- Spec sections: Camp letters (Táborová pošta); Encryption; Files; Removing a Registration.
- Codebase seams: `packages/schema/src/camps/camp/camp.resource.ts` (`CAMP_MODULES`), `apps/app/src/features/portal/`, `apps/api/src/core/files/file.service.ts`.

## Comments

- Shipped the Guardian and relative-facing **Táborová pošta** (Camp letters) module:
  - Camp module switches (`campLetters` in `CAMP_MODULES`/`SWITCHABLE_MODULES` and `campLettersShareLinksEnabled` on `camps`), reserved Camp slug `'posta'`, and RLS-protected `camp_letters` and `camp_letter_share_links` tables with cascading Participant/share-link FKs.
  - Encrypted letter payloads (`encrypted_payload`) and photos (`FileService` with EXIF/metadata stripping), Europe/Prague writing window (`Turnus.startDate - 14d .. Turnus.endDate`), transactional per-`(participantId, targetDeliveryDate)` daily limit (`CAMP_LETTERS_DAILY_LIMIT_PER_PARTICIPANT`, default `1`, returning `409 camp_letter_daily_limit`), strict portal session scoping (`guardian` / `access_email`) and per-writer cookie scoping (`__Host-camp_letter_writer`, matching the existing `__Host-` session cookie convention) on `/posta/$token`.
  - Guardian priority controls (share-link revocation deleting pending letters + photos, 1-click cancellation of pending share-link letters), Portal Home Camp-time / pre-camp calendar dots, live A5 preview with client-side photo resizing, `share_link` audit actor kind with zero email/text leakage, and `erase_registration_protected()` scrubbing.
- Independent review fixes applied before merge:
  - Enforced a single deadlock-free lock hierarchy (`registrations` -> `participants` -> `camp_letter_share_links` -> `camp_letters`) across portal writes, share-link writes, share-link revocation and Turnus moves, eliminating the concurrent revoke-vs-create race.
  - Collected `camp_letters.photo_file_id` atomically via `DELETE ... RETURNING` in `ErasureRepository.erase()` so concurrent photo uploads cannot orphan stored objects during Erasure.
  - Wired Turnus move (`AdminRegistrationService.move`) to lock Participants and delete pending Camp letters and their photos.
  - Made `writerEmail` optional on share-link letter edits, added composer recovery if photo upload fails after letter creation, mapped all field validation and delete errors to Czech messages, keyed `CampLetterShareLinksCard` by selected Participant, deduplicated `ParticipantDotsList`, and removed a duplicate `campLetterWriterKind` key in `audit.json`.
