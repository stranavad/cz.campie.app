# 102 - Camp Setup Wizard (Wave 2: seasonal checklist, module activation and role presets)

Status: done
Stage: 2
Episode: E2 Camp setup
Blocked by: 101
Stories: 24, 35, 51, 56

## What to build

Add the post-launch seasonal checklist and eliminate the silent "module is off" and bare-permissions UX traps across Camp setup and team invitations:

1. **Wave 2 seasonal checklist on `Přehled`.** Appears as a calm, collapsible/dismissible card (`"Co ještě připravit před létem"`) only after Wave 1 is complete (for admins with Camp settings read). Lists 4 seasonal milestones derived from live data:
   - **Souhlasy v portálu** - clicking auto-enables `consents` (for Camp settings write) and opens the starter Consents picker (`GDPR`, `Provozní souhlasy`).
   - **Dokumenty od rodičů** - clicking auto-enables `documents` (and `generatedDocuments` once available) and opens Document types.
   - **Zdravotní list** (shown once E10 ships) - clicking auto-enables `healthRecord` and opens Health record setup.
   - **Tým a táborové nástroje** - concise links with 1-line Czech explanations to invite team members and enable Stage 3 modules (`Oddíly`, `Vedoucí`, `Táborová pošta`).
2. **Module-aware Camp settings tabs and 1-click activation banners.**
   - Badge inactive module tabs (`Souhlasy · vypnuto`, `Dokumenty · vypnuto`, and future Stage 2/3 tabs) so organisers immediately see what Guardians can and cannot see.
   - On every module-gated Camp settings tab (`ConsentsSection`, `DocumentTypesSection`, and future Health / Letters tabs), render a prominent top banner when that module is off with a 1-click **`"Zapnout modul pro rodiče"`** button (calling the existing Camp modules update mutation directly, no trip back to tab 1).
3. **Role presets in `InviteForm`.** Add 3 one-click preset chips above `PermissionsFieldset` in team invitations (`"Hospodář / přihlášky"`, `"Zdravotník"`, `"Oddílový vedoucí"`) that pre-fill the 5 permission dropdowns with sensible defaults (pure frontend helper, zero backend schema changes), plus short 1-line Czech hints under each permission area explaining what it grants.

## Acceptance criteria

- [x] Wave 2 seasonal card renders on `Přehled` only after Wave 1 is completed and reflects live configuration status per item.
- [x] Opening an inactive module tab (e.g. `Souhlasy` or `Dokumenty` while disabled) displays the disabled banner; clicking `"Zapnout modul pro rodiče"` enables that module on the Camp via API and updates UI state immediately (403 / hidden button for Camp settings read-only).
- [x] `InviteForm` role presets pre-fill the 5 permission areas accurately and still allow manual overrides before submitting.
- [x] `pnpm check-types`, `pnpm lint`, `pnpm test` and `pnpm build` pass across workspaces.

## Notes

- Spec sections: Other; Identity, permissions and audit.
- Codebase seams: `apps/app/src/features/admin-home/`, `apps/app/src/features/camps/components/camp-settings-tabs.tsx`, `apps/app/src/features/camps/components/consents-section/`, `apps/app/src/features/camps/components/document-types-section/`, `apps/app/src/features/members/components/permissions-fieldset/`.

## Comments

Shipped Wave 2 of the Camp Setup Wizard, module-aware Camp settings tabs and 1-click activation banners, and role presets in team invitations:

- **API & schema:** Extended `GET /setup-progress` with live `seasonal` status (`consents`, `documents`, `members`) backed by lightweight `LIMIT 1` / `LIMIT 2` repository existence checks (`ConsentRepository.hasAnyForCamp`, `DocumentTypeRepository.hasAnyForCamp`, `MembershipRepository.hasMoreThanOneMember`, `InvitationRepository.hasActive`) so no member PII or full rows are loaded. Made `UpdateCampBody.modules` partial with server-side row-locked merge (`mergeModules`) so 1-click module activation cannot overwrite concurrent module changes.
- **Frontend:** Added the collapsible, dismissible Wave 2 seasonal card (`SeasonalChecklist`) on `Přehled` shown only after Wave 1 completes (`wizardCompletedAt !== null`) for admins with Camp settings read, with auto-enable on click for `Souhlasy` (highlighting the starter picker via `?vzor=true`) and `Dokumenty`. Added `· vypnuto` badges on inactive module-gated Camp settings tabs and `ModuleDisabledBanner` with 1-click `"Zapnout modul pro rodiče"` (hidden for read-only admins) that keeps the mounted first-tab `CampForm` switches in sync. Added 3 least-privilege role preset chips (`Hospodář / přihlášky`, `Zdravotník`, `Oddílový vedoucí`) above `PermissionsFieldset` in `InviteForm` plus 1-line Czech hints for every permission area.
- **Deliberately deferred:** The Health record seasonal milestone (E10 / issues 103-105), `generatedDocuments` auto-enable (E11 / issue 106), and Stage 3 module links (`Oddíly`, `Vedoucí`, `Táborová pošta`) are intentionally omitted until their underlying modules ship and join `SWITCHABLE_MODULES`.
- **Review fixes:** Removed premature copy promising unavailable Stage 3 modules from the third seasonal row so it only points to team invitations and currently switchable Camp modules; switched 1-click module toggles to partial `PATCH /camps/:campId` (`modules` merge) to eliminate lost-update races; replaced full-row/PII reads in `SetupProgressService` with existence checks; renamed `seasonal.team` to `seasonal.members` to follow the glossary; dropped the hardcoded product prefix from the dismissal `localStorage` key; narrowed `ModuleDisabledBanner` to `SectionCampModule` and removed 5 unused module translation keys.
