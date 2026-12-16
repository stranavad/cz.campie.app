# 110 - Oddíly: board UI with desktop/tablet drag-and-drop and phone pickers

Status: done
Stage: 3
Episode: E12 Oddíly
Blocked by: 100, 108, 109
Stories: 161, 162, 163, 164, 165, 166, 167, 168, 169

## What to build

Build the responsive Oddíly board UI and wire Oddíl filtering into the Participant list and E11 free-form messages:

1. **Sidebar & access.** Add `Oddíly` under the Turnus sidebar group whenever `membershipAllows(membership, 'oddily', 'read')` and at least one Camp has `oddily` enabled.
2. **Board layout (`apps/app/src/features/oddily/`).**
   - Top notices:
     - If `genderFieldEnabled === false`, show an amber warning banner telling admins to enable `Pohlaví` on the registration form for accurate balancing (US 169).
     - If the viewing admin has `health: none`, display a calm 1-line notice: _"Zdravotní údaje a alergie zde nejsou zobrazené - přehled pro váš oddíl vám předá zdravotník."_
   - Columns: pinned `Nezařazení` (Unassigned) + reorderable Oddíl columns. Each Oddíl header shows name, count, `X♂ / Y♀`, `min-max` + **průměrný věk**, assigned Vedoucí chips (when `vedouci` module is on), and rename / reorder / delete actions (`oddily: write`).
   - **Interactions**:
     - **Desktop & tablet (`>= md`)**: Smooth drag-and-drop for moving Participant cards between columns (with optimistic update & rollback on error) PLUS a fast 1-click move picker right on each card (faster than dragging across 8-12 columns!).
     - **Phones (`< md`)**: Pickers-only (no drag-and-drop on phones) with clean stacked/collapsible Oddíl sections and move dropdowns.
   - **Participant card**: Name, gender symbol + `Age on start`, **sibling indicator** (when sharing `registrationId` with another child in the Turnus), short **`campFriend`** preview snippet (dimmed once `campFriendHandled` is ticked), note icon, **non-clinical `"Nefotit / souhlas"` warning pill** when `hasDeclinedOrMissingConsent`, and friend badges (green `✓` when in same Oddíl, amber `⚠` when split or Unassigned).
   - **Participant detail drawer/dialog**: Full `campFriend` text with 1-click `"Vyřízeno"` toggle, Friend preference autocomplete (same Turnus Registered Participants), private Oddíly note editor, and `"Přesunout do oddílu"` with **"Přesunout i s kamarády"** checkbox.
   - Read-only mode (`oddily: read`): All editing/drag/move/create controls cleanly hidden.
3. **Cross-feature wiring.**
   - Show the child's Oddíl badge on `ParticipantList` and `RegistrationDetailPage` (when `oddily` module is on) and wire the `oddilId` filter into `ParticipantList` and E11 free-form Turnus messages (issue 108).

## Acceptance criteria

- [x] Board renders cleanly in light and dark themes at 390px (pickers-only), tablet, and 1440px (drag-and-drop + quick pickers), with zero raw colours or native pickers.
- [x] `oddily: read` views the board, friend links, notes, Vedoucí names (assigned Vedoucí chips deferred to issue 111 once `oddil_vedouci` exists) and non-clinical Consent warning without edit controls; `health: none` sees the calm 1-line notice and zero clinical data.
- [x] Optimistic move updates friend badges (`✓` / `⚠`) immediately and rolls back cleanly on API error.
- [x] `pnpm --filter app check-types`, `lint` and `build` pass.

## Notes

- Spec sections: Oddíly and Vedoucí.
- Port from Domino (UX reference): `apps/portal/src/pages/admin/Oddily.vue`.
- Keep DnD lightweight (native HTML5 drag events or a minimal pointer helper gated behind `>= md`, avoiding heavy dependencies).

## Comments

### 2026-12-16 - Shipped

- Added `/platform/oddily` board UI (`apps/app/src/features/oddily/`), sidebar navigation entry under Turnus (`oddily: read` + Organisation `hasOddily`), and specialist admin home shortcut.
- Implemented desktop/tablet (`>= md`) horizontal board with pinned `Nezařazení` column, lightweight HTML5 drag-and-drop for Participants and column reordering, 1-click move pickers on every card, stats bar (`X♂ / Y♀`, age range, average age), non-clinical Consent warning pill, sibling indicator, `campFriend` preview + `Vyřízeno` toggle, friend badges (`✓` / `⚠`), and Participant detail dialog (friend autocomplete, note editor, move with optional `"Přesunout i s kamarády"`).
- Implemented phone (`< md`) stacked collapsible pickers-only view without drag-and-drop, read-only mode (`oddily: read`), `health: none` calm notice, and amber `genderFieldEnabled === false` notice.
- Wired Oddíl badges and filtering into `ParticipantList`, `RegistrationDetailPage`, `SelectedTurnus` (`hasOddily` and Turnus `oddily` list), and E11 free-form Turnus messages (compose filter + history badge), with API integration tests.
- Deferred assigned Vedoucí chips in Oddíl column headers to issue 111 (where `vedouci` and `oddil_vedouci` are introduced, matching issue 109's design); tracked in `docs/issues/111-vedouci-roster-vypis-2027-and-documents.md`.
- Review fixes: gated `/platform/oddily` with an empty state when the Selected Turnus's Camp has `oddily` switched off; switched optimistic assign/note rollback to surgical per-participant/per-field restoration with in-flight mutation gating; cleared drag state on drop and pinned `Nezařazení` with `sticky left-0`; persisted unsaved friend edits before `"Přesunout i s kamarády"`; exposed Turnus `oddily` on `SelectedTurnus` so `ParticipantList` lists empty Oddíly in board order and displays `"neznámý oddíl"` for stale URL filters; cleared stale `oddilValue` in Turnus message compose; removed type assertions and `text/plain` drag payload fallback.
