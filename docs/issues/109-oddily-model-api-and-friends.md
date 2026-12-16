# 109 - Oddíly: model, board API and Friend preferences

Status: done
Stage: 3
Episode: E12 Oddíly
Blocked by: 42, 99
Stories: 161, 162, 163, 164, 165, 166, 168, 169

## What to build

Build the pure domain helpers and backend API for Stage 3 E12 Oddíly (group planning per Turnus):

1. **Pure helpers (`@repo/schema/oddily`).**
   - `ageOnStart(birthDate, turnusStartDate)` (completed years on Turnus start date in Europe/Prague calendar).
   - Group stats calculator: total count, `boys`, `girls`, `unknownGender`, `minAge`, `maxAge`, `averageAge` (rounded to 1 decimal), plus friend-link satisfaction helper (`together` vs `apart`, counting two Unassigned friends as `apart`).
   - Tested directly in `@repo/schema`.
2. **Database schema (RLS per Organisation, `apps/api/src/db/oddily/`).**
   - `oddily`: `id` (UUIDv7), `organisation_id`, `turnus_id`, `name` (1-100), `position` (int), `created_at` (with unique constraint `(turnus_id, id)` so issue 111's `oddil_vedouci` can reference it via composite FK).
   - `oddil_assignments`: `id`, `organisation_id`, `participant_id` (unique FK -> `participants`), `oddil_id` (FK -> `oddily` `ON DELETE CASCADE`), `created_at`.
   - `friend_preferences`: `id`, `organisation_id`, `participant_id`, `friend_participant_id`, `created_at` (symmetric pair stored once with canonical ordering `participant_id < friend_participant_id` and unique index `(organisation_id, participant_id, friend_participant_id)`, plus `CHECK (participant_id <> friend_participant_id)`).
   - `oddil_notes`: `id`, `organisation_id`, `participant_id` (unique), `note` (text max 5000), `camp_friend_handled` (boolean default `false` for 1-click marking free-text `campFriend` as addressed), `updated_at`.
3. **API (`apps/api/src/modules/oddily/`, gated by `@Requires('oddily', 'read' | 'write')`).**
   - `GET /turnusy/:turnusId/oddily` (`oddily: read`): Returns ordered Oddíly, all **Registered** (non-Cancelled) Participants of the Turnus with `{ id, registrationId, firstName, lastName, gender, ageOnStart, oddilId, campFriend, campFriendHandled, note, friendIds, hasDeclinedOrMissingConsent }`, and `genderFieldEnabled: boolean` (so UI warns if `gender` is off on the Camp's form). (Assigned Vedoucí are added cleanly in issue 111 once `vedouci` exists.)
   - **Privacy boundary**: Returns **zero** health data (no allergies, CAVE, or healthNote) and exposes only the non-clinical `hasDeclinedOrMissingConsent` boolean (true if any active Consent is unsigned, Withdrawn, or has a declined `yes_no` item) without requiring `registrations: read`.
   - **Cancelled & Moved Participants**: Cancelled Participants are hidden from the board and their friend edges are filtered out on read **without deleting historical records** (fixing Domino's stale-friend-ID 400 bug!). Moving a Registration to another Turnus (`admin-registration.service.ts`) explicitly removes its `oddil_assignments` and Turnus-bound `friend_preferences`.
   - Mutations (`oddily: write`, all audited as `oddil.*`, targeting `targetType: 'participant', targetId: participantId` for assignment/note/friend actions and omitting raw `note`/friend text from unencrypted audit diffs so `erase_registration_protected()` scrubs them cleanly): create, rename, reorder (`PUT /reorder`), delete Oddíl (cascades assignments back to Unassigned), assign/unassign Participant (including optional `includeFriends: boolean` to move linked friends together), set Friend preferences (`PUT /participants/:id/friends`, validating all IDs are Registered in the same Turnus), update Oddíl note / `campFriendHandled`.
   - Expose `oddily` module switch on Camp (when switched on while `gender` is off on the Camp's registration form, return warning flag per US 169).
   - Wire `oddil_assignments`, `friend_preferences`, and `oddil_notes` into `ErasureRepository.erase()`.

## Acceptance criteria

- [x] Pure tests in `@repo/schema` verify `ageOnStart` edge cases (birthday before/on/after start date, leap year) and group stats (`minAge`, `maxAge`, `averageAge`, unknown gender).
- [x] Symmetric Friend preferences: linking A -> B makes B show A; cancelling B hides B from A's active `friendIds` without failing subsequent saves of A's friends; moving A's Registration to another Turnus clears A's Oddíl assignment and friend edges.
- [x] Deleting an Oddíl returns its members to Unassigned (`oddilId: null`).
- [x] `oddily: read` gets the board (including non-clinical Consent warning flag, zero health data) and receives 403 on all mutations; `oddily: none` gets 403 everywhere.
- [x] `Erasure` deletes `oddil_assignments`, `friend_preferences` and `oddil_notes` and scrubs all Participant-targeted `oddil.*` audit entries; tenant isolation and audit entries verified.

## Notes

- Spec sections: Oddíly and Vedoucí.
- Port from Domino: `apps/api/src/admin-group/admin-group.controller.ts`, `admin-group.service.ts`, `age.helper.ts`, `docs/adr/0002-friend-preference-separate-from-camp-friend.md`.
- Vedoucí assignment to Oddíly (`oddil_vedouci`) lives cleanly in issue 111 (blocked by 109) to avoid any circular dependency.

## Comments

### 2026-12-16 - Shipped

- Added `@repo/schema/oddily` with contracts, `ageOnStart` re-export, `calculateOddilStats`, `friendLinkStatus`, `summarizeFriendLinks`, and unit tests.
- Added RLS-protected tables `oddily`, `oddil_assignments`, `friend_preferences` (canonical ordering `participant_id < friend_participant_id`), and `oddil_notes` with Drizzle migration. `oddily` exposes the organisation-scoped composite unique constraint `(organisation_id, turnus_id, id)` for issue 111's `oddil_vedouci` FK.
- Implemented `OddilyModule` (`GET /turnusy/:turnusId/oddily`, create, rename, reorder, delete, assign with optional `includeFriends`, symmetric Friend preferences, and private Oddíly notes / `campFriendHandled`) with zero health data, non-clinical Consent flags via `ConsentSignatureService.hasDeclinedOrMissingOf`, `oddily.*` audit catalogue entries, Camp `oddily` module toggle + `oddilyGenderWarning` flag/alert, Turnus-move cleanup, and `ErasureRepository` wiring.
- Review fixes: silently drop stale Cancelled/Erased friend IDs from the same Turnus on `setFriends` while keeping 400 `oddil_friend_invalid` for self, unknown, or cross-Turnus IDs; lock Turnus (`FOR UPDATE`) on create/reorder/remove and target Oddíl (`FOR SHARE`) on assign to prevent position and delete races; use dedicated `hasOddilNote` audit field label and record `oddilCleared` on `registration.move`; require `oddilyGenderWarning` on `CampEntity.toDto`; declare `oddil_note_change_empty` in `ODDIL_ERROR_CODES`.
