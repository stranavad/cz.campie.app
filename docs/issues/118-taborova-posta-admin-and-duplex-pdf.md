# 118 - Táborová pošta: admin moderation cockpit and 2x A5 duplex stationery PDF

Status: done
Stage: 3
Episode: E16 Pošta
Blocked by: 106, 109, 117
Stories: 206, 207, 208, 209

## What to build

Build the camp-side **Táborová pošta** admin moderation cockpit and realistic 2x A5 duplex stationery PDF printing pipeline:

1. **Admin moderation & print API (`apps/api/src/modules/camp-letters/admin/`).**
   - **Permissions**:
     - `Registrations: read`: list letters for Selected Turnus (viewing decrypted content + **writer's email** in admin UI for moderation), view `"0 dopisů"` homesick list, generate print PDFs (batch, single re-print, or 2-sample duplex test sheet), and mark printed.
     - `Registrations: write`: decline a `pending` letter internally (`POST /camp-letters/:id/decline` with optional encrypted internal reason - **NO automated email sent to Guardian**) and undo an accidental decline (`POST /camp-letters/:id/restore` -> back to `pending`).
   - **Smart queues (`GET /turnusy/:turnusId/camp-letters`)**:
     - `due_today` (default): `status === 'pending'` AND `targetDeliveryDate <= today` (Prague) AND Participant is Registered (never stranding yesterday's afternoon letters!).
     - `upcoming`: `status === 'pending'` AND `targetDeliveryDate > today` (grouped by `targetDeliveryDate`).
     - `printed`: `status === 'printed'` (newest `printedAt` first, showing `printedBy` and print batch ID for re-print).
     - `declined`: `status === 'declined'`.
     - `zero_letters`: Registered Participants of the Selected Turnus who have received `0` non-declined letters so far (for spotting homesick children early).
     - Also flags any `pending` letters whose `targetDeliveryDate` fell outside the Turnus's dates after a Registration Move, and automatically excludes Cancelled Participants from print batches.
   - **Atomic batch print & mark-printed (`POST /turnusy/:turnusId/camp-letters/print`, `Registrations: read`)**:
     - Accepts `{ mode: 'duplex_photos_only' | 'single_no_photos' | 'duplex_all' | 'front_only', letterIds?: string[], markPrinted: boolean }`.
     - **Critical race-condition guard**: Snapshots the **exact `letterIds[]`** baked into the PDF job (`generated_pdf_jobs` from issue 106, which supports both Turnus-level batches and Camp-level test sheets); only those exact IDs transition to `printed` (`printedAt`, `printedBy`) - never a blind `WHERE targetDate = X` update!
     - Supports single-letter or batch **Re-print** (`markPrinted: false`) and a **2-sample duplex test sheet** (`POST /camps/:campId/camp-letters/test-sheet`) so camps test printer alignment before camp starts.
   - Audit `camp_letter.print`, `camp_letter.decline`, `camp_letter.restore` targeting `participant` / `turnus` (never logging encrypted letter text).
2. **Realistic 2x A5 stationery PDF template (`DocumentService` + Gotenberg).**
   - **Page geometry**: **A4 portrait** with **2x A5 landscape letters stacked vertically** separated by a subtle dashed center cut line and symmetric horizontal margins (**long-edge duplex friendly**: top front aligns with top back, bottom front aligns with bottom back even when flipping paper manually!).
   - **Front side (realistic stationery)**: Warm stationery frame/paper accent, decorative postage stamp graphic, Camp postmark displaying Camp name, delivery date, and the Participant's **current Oddíl resolved at print time** (when `oddily` is on, so loose cut A5 sheets never get mixed up), bold stylized recipient title, clean readable letter body, optional sender display name - **STRICTLY NEVER printing `writer_email`**.
   - **Back side (photo postcard)**: When a letter has `photo_file_id`, renders the decrypted photo cleanly framed on the matching A5 half, with a tiny unobtrusive recipient name + Oddíl micro-caption along the bottom margin (instant check that duplex flip worked!).
   - **Duplex alignment safety**: Sorted by `Oddíl` (if active) then `lastName, firstName`. In duplex modes (`duplex_photos_only`, `duplex_all`), every front page is ALWAYS followed by its exact paired back page; for odd letter counts or letters without a photo in `duplex_all`, the corresponding back A5 half renders cleanly blank (or subtle light stationery back) so photos can NEVER shift onto the wrong child's letter!
3. **Admin UI (`Pošta` under Turnus sidebar group, visible when `campLetters` is on).**
   - Queue tabs (`K tisku k dnešku (+ zpožděné)`, `Budoucí dny`, `Vytištěné`, `Zamítnuté`, `0 dopisů`).
   - Pre-print summary strip showing exact letter count, photo count, and A4 sheet count (_"31 dopisů (14 s fotkou) -> 16 listů A4"_) + crisp printer hint (_"A4 na výšku · oboustranně po delší straně"_) + `"Vytisknout zkušební list"`.
   - One-click split print buttons (_"Tisknout s fotkou (oboustranně)"_ / _"Tisknout bez fotky (jednostranně)"_ / _"Jen přední strany"_) + `"Znovu vytisknout"` on any printed letter/batch.

## Acceptance criteria

- [x] Default queue `due_today` returns `pending` letters with `targetDeliveryDate <= today` (including late letters from previous days) and excludes Cancelled Participants.
- [x] Printing with `markPrinted: true` marks only the exact snapshotted `letterIds[]` as `printed` even if a new letter arrives concurrently.
- [x] Rendered HTML/PDF places 2x A5 landscape fronts on A4 portrait, resolves current Oddíl at print time, includes paired blank back halves for odd counts / no-photo letters in duplex mode, and **never contains `writer_email` anywhere in the rendered HTML**.
- [x] `Registrations: read` can list (seeing `writer_email`), print, re-print, and mark printed, and receives 403 on decline/restore; `Registrations: write` can decline (sending zero emails to Guardians) and restore (`declined -> pending`).
- [x] `zero_letters` returns Registered Participants with zero non-declined letters; tenant isolation and audit entries verified.

## Notes

- Spec sections: Camp letters (Táborová pošta); Generated documents and printouts.
- Codebase seams: `apps/api/src/modules/documents/pdf-jobs/` (issue 106 shared async PDF pipeline), `apps/api/src/core/documents/document.service.ts`.

## Comments

- Shipped the **Táborová pošta** admin moderation cockpit and 2x A5 duplex stationery PDF pipeline:
  - Added nullable `print_batch_id` (indexed with `turnus_id`) on `camp_letters`, `camp_letters_batch` / `camp_letters_test_sheet` async PDF job kinds in `GeneratedPdfJobService`, and `hasCampLetters` on `SelectedTurnus` so the `Pošta` sidebar entry appears without needing Camp settings permission.
  - Added admin endpoints (`GET /turnusy/:turnusId/camp-letters`, `POST /turnusy/:turnusId/camp-letters/print`, `POST /camps/:campId/camp-letters/test-sheet`, `POST /camp-letters/:id/decline`, `POST /camp-letters/:id/restore`) with row-locked exact `letterIds[]` snapshotting, encrypted internal decline reasons (sending zero Guardian emails), `zero_letters` homesick view, and `camp_letter.print` / `camp_letter.decline` / `camp_letter.restore` audit entries (logging only encrypted field names, never plaintext).
  - Built `CampLettersStationeryDocument` rendering 2x A5 landscape letters per A4 portrait sheet with long-edge duplex alignment, decorative stamp, Camp postmark with Oddíl resolved at print time, paired blank back halves for odd counts or no-photo letters, micro-caption back checks, and type-level exclusion of `writerEmail`.
  - Built the `/platform/posta` admin UI with queue tabs, pre-print sheet/photo summary bar, one-click split duplex/single-sided/front-only print actions, 2-sample duplex test sheet button, batch and single re-print, and internal decline/restore controls.
- Notable decisions and independent review fixes:
  - `outOfTurnusDates` flags pending letters outside `Turnus.startDate..Turnus.endDate` (such as after Turnus date edits); Registration Move already removes pending Camp letters and their photos per issue 117.
  - Replaced the per-sheet `<div>` wrapper in `CampLettersStationeryDocument` with `<Fragment>` so `.sheet-page + .sheet-page` breaks cleanly between every sheet in multi-sheet batches.
  - Kept snapshotted `printed` letters in `renderBatch` even if a Participant is Cancelled before the worker runs so the generated PDF and `printed` status stay 1-to-1.
  - Capped PDF batches at `CAMP_LETTER_MAX_PRINT_BATCH_SIZE` (40 letters, sorted deterministically by Oddíl + surname so leftover due letters stay pending), validated PDF job params with Zod, switched the UI print bar to reuse `summarizeCampLetterPrintBatch` and send the exact displayed `letterIds[]`, separated the active PDF banner from the due-today print bar, removed the dead legacy batch branch, and added integration tests for multi-sheet page-break structure, post-snapshot cancellation consistency, and read-only support access (`403 support_read_only`).
