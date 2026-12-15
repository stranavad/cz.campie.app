# 110 - Oddíly: board UI with desktop/tablet drag-and-drop and phone pickers

Status: ready-for-agent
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

- [ ] Board renders cleanly in light and dark themes at 390px (pickers-only), tablet, and 1440px (drag-and-drop + quick pickers), with zero raw colours or native pickers.
- [ ] `oddily: read` views the board, friend links, notes, Vedoucí names and non-clinical Consent warning without edit controls; `health: none` sees the calm 1-line notice and zero clinical data.
- [ ] Optimistic move updates friend badges (`✓` / `⚠`) immediately and rolls back cleanly on API error.
- [ ] `pnpm --filter app check-types`, `lint` and `build` pass.

## Notes

- Spec sections: Oddíly and Vedoucí.
- Port from Domino (UX reference): `apps/portal/src/pages/admin/Oddily.vue`.
- Keep DnD lightweight (native HTML5 drag events or a minimal pointer helper gated behind `>= md`, avoiding heavy dependencies).
