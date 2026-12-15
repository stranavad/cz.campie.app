# 114 - Camp health log: mobile zdravotník UI and thumb-friendly SVG Tick map

Status: ready-for-agent
Stage: 3
Episode: E14 Health log
Blocked by: 109, 113
Stories: 176, 177, 178, 179, 180, 181, 182, 183

## What to build

Build the Camp health log UI inside `/platform/zdravotnik`, engineered for fast 30-second mobile/tablet logging under camp conditions (flaky signal, thumb taps, calm Czech clinical wording):

1. **Unified `/platform/zdravotnik` navigation & top controls.**
   - Two clean tabs inside `/platform/zdravotnik` (showing only enabled modules): `Zdravotní listy` (issue 105) and `Zdravotnický deník` (this issue).
   - Top of `Zdravotnický deník`: fast search box (_"Hledat dítě nebo oddíl..."_ filtering by first name, surname, or Oddíl) + prominent sticky **`+ Nový záznam`** and **`+ Klíště`** actions (`health: write`).
   - Timeline list sorted newest-first merging Health incidents and Ticks, with toggle `"Zobrazit stornované"` (off by default, showing stornované entries as collapsed muted rows when toggled on).
2. **30-second Health incident composer (`health: write`).**
   - Picking a Participant pins a **compact clinical safety header** at the top of the form: red CAVE + EpiPen banner (always shown when `hasEpipen`, even if `cave` is empty), amber Allergies + Regular meds summary, expandable drawer to full Health record + one-tap `tel:` Guardian phone buttons (US 180).
   - Pre-fills `"Kdo zapsal / podepsal"` from logged-in admin's name and `"Kdy se stalo"` to current Prague time.
   - Keeps `"Znění pro rodiče"` textarea + `"Odeslat rodičům upozornění e-mailem"` checkbox (unchecked by default) hidden behind the `"Zobrazit rodičům v portálu"` toggle (OFF by default), with a 1-click `"Zkopírovat text a upravit"` helper when toggled ON.
   - **Weak-signal resilience**: Mirrors unsaved form text in `sessionStorage` keyed by Participant and never clears inputs or closes the drawer on network error (shows _"Nepodařilo se uložit (slabý signál?) - text zůstal zachován"_ + `"Zkusit znovu"`).
3. **Calm Czech immutability UX.**
   - Action labels: `"Opravit záznam"` (hint: _"Původní verze zůstane uložená v historii"_) and `"Stornovat chybný záznam"` with 1-tap reason chips (`Zapsáno jinému dítěti`, `Duplicitní záznam`, `Jiný důvod`).
   - Revised entries show the latest clinical wording cleanly with a quiet expandable `"Upraveno · zobrazit původní znění"` disclosure.
4. **Thumb-friendly vector SVG Tick body map.**
   - Clean custom front/back vector SVG silhouettes (dark-theme and light-theme semantic tokens, crisp at any DPI, zero `sharp` dependency).
   - On phones (`< md`), render a full-width **`Přední strana | Zadní strana`** tab switch (~340 px wide instead of cramped side-by-side silhouettes); on desktop/tablet show both sides cleanly.
   - Tap to place pin -> repositionable confirmation -> 1-tap removal chips (`Vytaženo celé`, `Zůstala hlavička`, `K lékaři`) + optional note.
   - Display numbered pins (`#1, #2...`) on the SVG AND as a tappable list below (handling overlapping pins and explicitly noting any cancelled number, e.g. `Klíště #2 (č. 1 stornováno)`).

## Acceptance criteria

- [ ] Works cleanly at 390px and 1440px in both light and dark themes with zero raw colours, zero native pickers, and all strings via Czech i18n.
- [ ] `health: read` sees the unified timeline, revision history, and SVG Tick pins with all mutation controls hidden.
- [ ] Selecting a Participant in the incident/Tick composer displays their actual structured Health record safety header (CAVE, EpiPen, allergies, medications).
- [ ] Network failure during incident submit preserves typed fields and offers retry; `sessionStorage` draft survives accidental reload.
- [ ] `pnpm --filter app check-types`, `lint` and `build` pass.

## Notes

- Spec sections: Health record and Camp health log.
- Port from Domino (UX lessons only; Campie replaces raster `body.png` with vector SVG and shows the real structured Health record): `apps/portal/src/pages/admin/HealthIncidents.vue`, `apps/portal/src/components/admin/TickBodyManager.vue`.
