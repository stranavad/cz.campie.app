# 122 - Guardian portal restyle and Camp-time layout

Status: ready-for-agent
Stage: 2
Episode: E17 UI Restyle
Blocked by: 100
Stories: 78, 79, 80, 81, 83, 87

## What to build

Refine the Guardian portal (`OrganisationShell`, `apps/app/src/features/portal/`) so it breathes cleanly on desktop and mobile and is ready for Health records (104), generated documents (106-107), shared Health incidents (113), and Camp letters (117):

1. **Container & neutral branding (`OrganisationShell`).**
   - Widen the desktop portal column from `max-w-2xl` to `max-w-3xl` while keeping mobile-first single column and existing per-Registration routes (`$registrationId`, `dokumenty`, `souhlasy`, ready for `zdravotni-list` and `posta`).
   - Keep Organisation subdomains on neutral warm stone so each Camp's `--brand` carries them.
2. **Portal Home hierarchy & clarity.**
   - Flip Portal Home card order: lead with **`Ještě zbývá` (action checklist)** with `?dite=<participantId>` deep links that pre-select the tapped Participant on `dokumenty`, `souhlasy`, and future sub-routes.
   - When a Registration is paid in full, collapse `PaymentCard` into a calm single-line paid summary (with expandable breakdown) instead of a 38px `"0 Kč zbývá zaplatit"` hero.
   - Collapse completed past-season Registrations into an `"Archiv minulých táborů"` accordion so active Turnusy stay prominent.
3. **Automatic Camp-time portal mode.**
   - Between `Turnus.startDate` and `Turnus.endDate` (Europe/Prague), surface a calm `"Tábor právě probíhá (Den X z Y)"` top block on Portal Home with clean mount points ready for Camp letters (117) and shared Health incidents (113), tucking pre-camp setup cards neatly below.

## Acceptance criteria

- [ ] `apps/app` passes `pnpm --filter app check-types`, `lint` and `build` with zero raw colours, zero native pickers and all strings via Czech i18n.
- [ ] Tapping a child's checklist row in Portal Home navigates with `?dite=<participantId>` and selects that child on `dokumenty` and `souhlasy`.
- [ ] Paid-in-full Registrations render the compact paid summary; past-season Registrations collapse into the archive accordion; active Turnusy (`startDate..endDate`) display the Camp-time header block.

## Notes

- Spec sections: Architecture; Other.
- Codebase seams: `apps/app/src/core/organisation-shell/`, `apps/app/src/features/portal/`.
- Split out from issue 100 so admin restyle and Guardian portal restyle stay focused and independently reviewable.
