# 100 - App-wide UI restyle and sidebar Turnus navigation

Status: done
Stage: 2
Episode: E17 UI Restyle
Blocked by: 99
Stories: 78, 79, 80

## What to build

One focused, high-leverage visual and navigation polish pass across `apps/app`'s shared design tokens, primitives, and admin shell before Stage 2 and Stage 3 screens are built (Guardian portal layout is split cleanly into issue 122):

1. **Tokens and shared primitives (`apps/app/src/index.css`, `src/components/ui/*`).**
   - Calm corner radii globally via the single `--radius` token (e.g., `0.75rem` so cards shift from bubbly `28px` to crisp `18-20px` and inputs to `12-14px`).
   - Keep Organisation subdomains on neutral warm stone so each Camp's `--brand` carries them; preserve `--input` WCAG 3:1 contrast in light and dark themes; keep card borders without card shadows, no blur, and self-hosted Figtree + Bricolage Grotesque.
   - If canvas or surface neutrals are nudged, update the mirroring `--app-*` tokens in `apps/web/src/styles/global.css` in the same change so the marketing site's HTML screens stay in sync.
   - Increase vertical section breathing room where cards stack densely and soften nested borders/chips.
2. **Admin shell and navigation (`AdminLayout`, `AdminSidebar`, `useAdminNav`).**
   - Move `TurnusSwitcher` into the sidebar above the Turnus-scoped navigation group, showing both Turnus name and Camp/year context on the closed trigger, gated on any Turnus-scoped permission (`registrations || health || oddily || vedouci`).
   - Group sidebar navigation cleanly into **Turnus**, **Tábory a tým**, and **Organizace** (hiding disabled modules and unpermitted areas so simple camps stay uncluttered).
   - Polish the highest-traffic Stage 1 admin screens (Přehled, Přihlášky, Registration detail) for cleaner visual hierarchy and spacing.

## Acceptance criteria

- [x] `apps/app` builds cleanly (`pnpm --filter app check-types`, `lint`, `build`) and `apps/web` tests pass (`pnpm --filter web check-types`, `lint`, `build`, `test`) with `--app-*` tokens in sync if colours changed.
- [x] All existing styling rules pass (`theme/no-raw-colours`, `theme/no-native-pickers`, no raw JSX strings, both light and dark themes intact, WCAG 3:1 `--input` contrast preserved).
- [x] `TurnusSwitcher` renders in the sidebar for any Turnus-scoped admin role and preserves selection across navigation.

## Notes

- Spec sections: Architecture; Other.
- Codebase seams: `apps/app/src/index.css`, `apps/app/docs/styling.md`, `apps/app/src/core/platform-shell/`, `apps/web/src/styles/global.css`.
- Guardian portal restyle and Camp-time mode live in issue 122.

## Comments

### 2026-12-16 - Shipped UI restyle, sidebar Turnus navigation and review fixes

- Shipped calmer `--radius: 0.75rem` scale across `apps/app` (`rounded-3xl` 20px cards, `rounded-2xl` 14px inputs/panels, `rounded-xl` 12px tiles/controls, `rounded-sm`/`md`/`lg` re-based to 6/8/10px), nudged warm stone neutrals in `apps/app/src/index.css` synced with `--app-*` light/dark tokens in `apps/web/src/styles/global.css`, replaced hardcoded pixel card/panel radii across components, and increased spacing/hierarchy across shared primitives, Přehled, Přihlášky and Registration detail.
- Moved `TurnusSwitcher` into `AdminNav` (`variant="sidebar"` showing Turnus name + Camp/year context) with grouped sidebar navigation (**Turnus**, **Tábory a tým**, **Organizace**, plus **Platforma** for Platform operators) and updated `useBrandContainer()` to portal popups inside native modal `<dialog>` elements so the mobile drawer switcher stays interactive above the top layer.
- Notable decisions:
  - Added a separate **Platforma** sidebar group for the operator console so Platform operators do not mix platform-level navigation into an Organisation's groups.
  - Kept Registration detail structural layout intact and focused polish on spacing and card/description-list hierarchy; Guardian portal restyle stays in issue 122.
- Review fixes applied:
  - Raised dark theme `--input` from `#756c63` to `#786f66` so input borders meet WCAG 1.4.11 3:1 contrast even on `bg-muted` panels (`#282420`, ratio 3.13:1).
  - Hid the **Turnus** group heading for admins without Turnus-scoped permissions so `Přehled` does not appear under a Turnus heading without a switcher, deduplicated the `TURNUS_SCOPED_AREAS` check via `useSelectedTurnus().hasAccess`, and simplified `useAdminNav` to inferred `as const` types without manual path/label unions.
  - Removed the unused `className` prop on `TurnusSwitcher`, simplified `AdminHomePage`'s conditional layout and surfaced the Selected Turnus in `AdminHomePage`'s `PageHeader` description for mobile visibility, aligned `apps/app/docs/styling.md` with actual radius usage, and converted the last two hardcoded pixel radii in `features/portal/` (`upload-tiles.tsx`, `edit-form.tsx`) to `rounded-2xl`.
