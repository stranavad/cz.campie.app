# 116 - Printouts: clinical PDFs (health summaries, meds, log, ticks) and Bezinfekčnost vedoucích

Status: done
Stage: 3
Episode: E15 Printouts
Blocked by: 111, 113, 115
Stories: 187, 188

## What to build

Add the five clinical PDF printouts (all gated on `Health: read`, audited as `health_printout.create`, running on issue 115's async printout pipeline) plus _Bezinfekčnost vedoucích_:

1. **Zdravotní přehled pro zdravotníka (`Health: read`)**:
   - Turnus-wide A4 PDF excluding Cancelled Participants.
   - **Page 1 "Kritické stavy"**: High-visibility summary table highlighting every Participant with `cave` (life-threatening conditions), `hasEpipen` (always listed even when `cave` is empty), severe allergies, regular medications, diet restrictions, and non-swimmers, plus counts of unfilled / paper Health records.
   - **Detail section**: Full per-Participant health cards (alphabetical or grouped by Oddíl) including `birthNumber`, `insurer`, GP name/phone, Guardian emergency phone, all standard & custom Health record answers, and registration `healthNote` if present.
2. **Zdravotní přehled pro vedoucí oddílů (`Health: read`, shown when `oddily` module is on)**:
   - A4 PDF with **one section / page break per Oddíl** (replacing Domino's `.txt` handout).
   - Includes CAVE, EpiPen, allergies, diet, swimmer level, bedwetting, medications (with `podává zdravotník / bere si sám`), chronic/psychological notes (strictly health data; deliberately omits `oddil_notes` which belong to the Oddíly module).
   - **Privacy-minimized**: Deliberately **omits `rodné číslo`, insurer, GP, addresses, and Guardian contact details**, and stamps header/footer with `"DŮVĚRNÉ - ZDRAVOTNÍ ÚDAJE · Po turnusu vrátit zdravotníkovi / skartovat"`.
3. **Rozpis podávání léků (`Health: read`)**:
   - Landscape A4 PDF listing **only** Registered Participants who have at least one medication with `selfAdminister: false` (grouped by Oddíl or alphabetical): Participant name, Oddíl, medication name + dosage + purpose, and a clean blank sign-off grid (`R / P / V / N`) across the Turnus days.
4. **Zdravotnický deník turnusu (`Health: read`, shown when `campHealthLog` is on)**:
   - A4 PDF printing the Turnus's complete chronological Camp health log (Health incidents with latest clinical wording + revision indicator + optional storno appendix, plus Ticks with sequence number, date, side, removal status, and note) for KHS inspections, hospital transfers, and archiving prior to 6-month cleanup.
5. **Přehled klíšťat pro rodiče při odjezdu (`Health: read`, per-Participant)**:
   - Single-child A4 PDF slip triggered from `/platform/zdravotnik` on departure day: child's name, Turnus dates, vector SVG body diagram with numbered active Tick pins (`#1, #2...`), found dates, removal status, and a calm note reminding parents to watch the sites for 30 days (honouring US 183 that Ticks stay off the online portal).
6. _**Bezinfekčnost vedoucích**_ (`Health: read` OR `Vedoucí: read`, requires `vedouci` module on):
   - Portrait A4 PDF with Organisation legal identity & Camp branding, listing all Vedoucí assigned to the Selected Turnus (sorted Czech-locale by surname).
   - Columns: `#`, `Jméno`, `Příjmení`, **`Datum narození`** (blank writable line if unset - deliberately omitting `rodné číslo`), blank `Datum`, blank `Vlastnoruční podpis`.
   - Verify the § 10 odst. 3 zákona č. 258/2000 Sb. staff wording against `apps/web` kit sources before finalizing the template text.

## Acceptance criteria

- [x] Every clinical printout requires `health: read` (403 without, even for `registrations: write` or `oddily: write`), audits `health_printout.create` (hidden from admins without `health: read`), excludes Cancelled Participants, and runs asynchronously through `generated_pdf_jobs` + encrypted `FileService`.
- [x] _Zdravotní přehled pro vedoucí oddílů_ contains zero `rodné číslo`, insurer, GP, or address strings in its rendered HTML; _Zdravotní přehled pro zdravotníka_ highlights `hasEpipen` even when `cave` is empty.
- [x] _Rozpis podávání léků_ includes only `selfAdminister: false` medications; _Zdravotnický deník turnusu_ renders decrypted incidents and Ticks; single-child Tick slip renders active numbered SVG pins for that child only.
- [x] _Bezinfekčnost vedoucích_ includes only Vedoucí assigned to the Selected Turnus, prints _Datum narození_ (never `rodné číslo`), and allows both `health: read` and `vedouci: read` (403 without either).
- [x] Tenant isolation verified on every endpoint.

## Notes

- Spec sections: Generated documents and printouts; Health record and Camp health log; Oddíly and Vedoucí.
- Port from Domino: `apps/api/src/participant-health/services/oddil-health-export.helpers.ts` (minimization rules), `packages/printouts/src/printouts/BezinfekcnostVedouci.tsx` (replace `Rodné číslo` column with `Datum narození`).
- Before writing the _Bezinfekčnost vedoucích_ text, verify the exact § 10 odst. 3 zákona č. 258/2000 Sb. wording against the consolidated regulation.

## Comments

### Implemented and verified

- Shipped all five clinical Turnus/Participant PDF printouts (`health_summary_medic`, `health_summary_oddily`, `medication_schedule`, `health_log`, `tick_departure_slip`) on the async `generated_pdf_jobs` + encrypted `FileService` pipeline, gated strictly on `health: read` and audited as `health_printout.create` (hidden from admins without `health: read`).
- Shipped portrait A4 _Bezinfekčnost vedoucích_ (`bezinfekcnost_vedoucich`) gated on `health: read` or `vedouci: read` when the `vedouci` module is enabled, listing Turnus-assigned Vedoucí sorted in Czech locale by surname with `Datum narození` (never `rodné číslo`).
- Verified legal text against `apps/web/src/content/kit/guides/vedouci.ts` and `stravovani.ts`: § 10 odst. 1 and 2 zák. č. 258/2000 Sb. (health fitness certificate valid indefinitely from 1. 1. 2026 until health fitness changes) and § 10 odst. 3 + § 19 odst. 2 (epidemiologically significant activities for kitchen staff, without the abolished zdravotní průkaz); arrival-day signing is stated as a recommendation rather than borrowing children's § 9 odst. 3 1-day rule.
- Deliberate decision on `health_log` printout: follows acceptance criterion #1 strictly by excluding Cancelled Participants (matching all clinical printouts; if post-arrival cancelled Participants are ever needed for KHS archival, a follow-up toggle can opt them in).
- Key review fixes: switched _Zdravotní přehled pro vedoucí oddílů_ confidential stamp to fixed-position repeating header/footer with `table.page-frame` spacers so every printed page of a multi-page Oddíl carries the stamp; removed internal medic notes from the parent Tick departure slip; shared `TICK_BODY_OUTLINE_PATH` / `TICK_BODY_VIEWBOX` / `tickPctToSvgCoords` from `@repo/schema/health` across API and app and replaced raw hex colours with `PRINTOUT_COLORS`; gated `medication_schedule` on the `healthRecord` module (while keeping `health_summary_medic` available for emergency contacts and registration health notes); deduplicated Czech sorting in `VedouciRepository.listTurnusVedouciForBezinfekcnost`; guarded the departure slip button in `ParticipantTickMapDialog` with required `canPrintDepartureSlip`; split the large permissions/erasure integration test so every test finishes well within Vitest's 5s timeout under parallel load.
