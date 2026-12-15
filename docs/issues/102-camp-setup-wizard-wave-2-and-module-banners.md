# 102 - Camp Setup Wizard (Wave 2: seasonal checklist, module activation and role presets)

Status: ready-for-agent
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

- [ ] Wave 2 seasonal card renders on `Přehled` only after Wave 1 is completed and reflects live configuration status per item.
- [ ] Opening an inactive module tab (e.g. `Souhlasy` or `Dokumenty` while disabled) displays the disabled banner; clicking `"Zapnout modul pro rodiče"` enables that module on the Camp via API and updates UI state immediately (403 / hidden button for Camp settings read-only).
- [ ] `InviteForm` role presets pre-fill the 5 permission areas accurately and still allow manual overrides before submitting.
- [ ] `pnpm check-types`, `pnpm lint`, `pnpm test` and `pnpm build` pass across workspaces.

## Notes

- Spec sections: Other; Identity, permissions and audit.
- Codebase seams: `apps/app/src/features/admin-home/`, `apps/app/src/features/camps/components/camp-settings-tabs.tsx`, `apps/app/src/features/camps/components/consents-section/`, `apps/app/src/features/camps/components/document-types-section/`, `apps/app/src/features/members/components/permissions-fieldset/`.
