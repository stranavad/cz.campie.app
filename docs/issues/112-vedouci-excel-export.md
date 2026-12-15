# 112 - Vedoucí: Excel export with výpis compliance and opt-in rodné číslo

Status: ready-for-agent
Stage: 3
Episode: E13 Vedoucí
Blocked by: 46, 111
Stories: 174

## What to build

Add an asynchronous Excel export for Vedoucí covering either the Selected Turnus or all Vedoucí of the Camp, including 2027 _výpis z rejstříku trestů_ compliance columns (for KHS inspections) and opt-in audited `rodné číslo`:

1. **Backend export (`apps/api/src/modules/vedouci/export/` or extending `participant_exports`).**
   - Endpoint (`POST /camps/:campId/vedouci/export`, `Vedoucí: read`): accepts `{ turnusId?: string | null, includeBirthNumber: boolean }` (default `includeBirthNumber: false`).
   - Async BullMQ job building `.xlsx` via `ExcelJS`, stored encrypted via `FileService`, served via 5-minute signed download link, auto-expiring after 24 hours via `housekeeping.organisation`.
   - Columns: `Jméno`, `Příjmení`, `Funkce`, `Datum narození`, optional `Rodné číslo` (decrypted inside job ONLY when `includeBirthNumber === true`), `Adresa`, `E-mail`, `Telefon`, `Číslo účtu`, `Turnusy` (or assigned `Oddíl` when scoped to a Turnus), plus **2027 _výpis_ KHS columns** (`Výpis - stav`, `Datum vydání výpisu`, `Zkontroloval`, `Datum kontroly`).
   - Audit entry `export.create` recording `scope` (`turnus` / `camp`) and `sensitiveColumns: ['birthNumber']` whenever `includeBirthNumber === true`.
2. **Admin UI (on the `Vedoucí` roster page).**
   - `"Exportovat do Excelu"` dialog/panel with scope toggle (`Vybraný turnus` / `Všichni vedoucí tábora`) and unchecked-by-default `"Zahrnout rodné číslo"` checkbox, polling to download button.

## Acceptance criteria

- [ ] Export produces a valid `.xlsx` with Czech headers, assigned Oddíl (when Turnus-scoped), and 2027 _výpis_ verification columns.
- [ ] When `includeBirthNumber` is `false`, `Rodné číslo` column is omitted completely; when `true`, decrypted values appear in the workbook and the `export.create` audit entry records `sensitiveColumns: ['birthNumber']`.
- [ ] Stored export file is encrypted in `FileStorage` and expired by housekeeping after 24 hours.
- [ ] `vedouci: read` can export; `vedouci: none` gets 403; cross-Organisation export requests and downloads return 403/404.

## Notes

- Spec sections: Export; Oddíly and Vedoucí.
- Codebase seams: `apps/api/src/modules/registrations/participant-export/`, `apps/api/src/modules/housekeeping/`.
