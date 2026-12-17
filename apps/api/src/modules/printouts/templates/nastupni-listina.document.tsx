import type { NastupniBoardingGroup, NastupniChecklistColumn, NastupniListinaModel } from '@repo/schema/printouts';

import type { Letterhead } from '../../../core/documents/document-layout.tsx';
import { LandscapePrintoutLayout, PRINTOUT_COLORS, PrintoutFooter, PrintoutHeader } from './printout-layout.tsx';

export interface NastupniListinaProps {
  readonly turnusName: string;
  readonly generatedAtLabel: string;
  readonly showOddil: boolean;
  readonly model: NastupniListinaModel;
}

// A4 landscape (297mm) minus left/right page margins (10mm each).
const PRINT_WIDTH_MM = 277;
const INDEX_COL_MM = 8;
const PHONE_COL_MM = 28;
const CHECKIN_COL_MM = 16;
const BEZINFEKCNOST_COL_MM = 25;
const MIN_CHECKLIST_COL_MM = 15;
const PREFERRED_MIN_CHECKLIST_COL_MM = 16;
const MAX_CHECKLIST_COL_MM = 36;
// Approximate glyph width of 7.5pt bold Noto Sans plus horizontal cell padding.
const HEADER_CHAR_MM = 1.65;
const HEADER_PADDING_MM = 4;

interface ColumnWidths {
  readonly index: string;
  readonly participant: string;
  readonly oddil: string;
  readonly guardian: string;
  readonly phone: string;
  readonly missing: string;
  readonly checklist: readonly string[];
  readonly checkin: string;
  readonly bezinfekcnost: string;
}

function toPercent(mm: number): string {
  return `${((mm / PRINT_WIDTH_MM) * 100).toFixed(2)}%`;
}

function idealChecklistColumnMm(label: string): number {
  const trimmed = label.trim();
  const longestWordLength = trimmed.split(/\s+/).reduce((max, word) => Math.max(max, word.length), 0);
  const longestWordMm = longestWordLength * HEADER_CHAR_MM + HEADER_PADDING_MM;
  const twoLineMm = Math.ceil(trimmed.length / 2) * HEADER_CHAR_MM + HEADER_PADDING_MM + 1;

  return Math.min(MAX_CHECKLIST_COL_MM, Math.max(PREFERRED_MIN_CHECKLIST_COL_MM, longestWordMm, twoLineMm));
}

function sizeChecklistColumnsMm(columns: readonly NastupniChecklistColumn[], showOddil: boolean): number[] {
  if (columns.length === 0) {
    return [];
  }

  const budgetMm = showOddil ? 105 : 120;
  const ideals = columns.map((column) => idealChecklistColumnMm(column.label));
  const totalIdeal = ideals.reduce((sum, width) => sum + width, 0);

  if (totalIdeal <= budgetMm) {
    return ideals;
  }

  // Keep short labels (e.g. "Platba") readable at MIN_CHECKLIST_COL_MM and compress only the excess width.
  const floorTotal = columns.length * MIN_CHECKLIST_COL_MM;
  const excessBudget = Math.max(0, budgetMm - floorTotal);
  const totalExcess = ideals.reduce((sum, width) => sum + Math.max(0, width - MIN_CHECKLIST_COL_MM), 0);

  if (totalExcess === 0) {
    return ideals.map(() => budgetMm / columns.length);
  }

  return ideals.map(
    (width) => MIN_CHECKLIST_COL_MM + (Math.max(0, width - MIN_CHECKLIST_COL_MM) / totalExcess) * excessBudget,
  );
}

function computeColumnWidths(
  columns: readonly NastupniChecklistColumn[],
  showOddil: boolean,
  isCompact: boolean,
): ColumnWidths {
  const fixedUtilityMm = INDEX_COL_MM + PHONE_COL_MM + CHECKIN_COL_MM + BEZINFEKCNOST_COL_MM;
  const checklistMm = isCompact ? [] : sizeChecklistColumnsMm(columns, showOddil);
  const missingMm = isCompact ? (showOddil ? 86 : 98) : 0;
  const variableMm = isCompact ? missingMm : checklistMm.reduce((sum, width) => sum + width, 0);
  const textBudgetMm = PRINT_WIDTH_MM - fixedUtilityMm - variableMm;

  const participantMm = showOddil ? textBudgetMm * 0.39 : textBudgetMm * 0.52;
  const oddilMm = showOddil ? textBudgetMm * 0.24 : 0;
  const guardianMm = textBudgetMm - participantMm - oddilMm;

  return {
    index: toPercent(INDEX_COL_MM),
    participant: toPercent(participantMm),
    oddil: toPercent(oddilMm),
    guardian: toPercent(guardianMm),
    phone: toPercent(PHONE_COL_MM),
    missing: toPercent(missingMm),
    checklist: checklistMm.map(toPercent),
    checkin: toPercent(CHECKIN_COL_MM),
    bezinfekcnost: toPercent(BEZINFEKCNOST_COL_MM),
  };
}

const STYLES = `
  .sheet {
    display: flex;
    flex-direction: column;
    min-height: calc(100vh - 2pt);
  }
  .legend {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 12pt;
    font-size: 7.5pt;
    color: ${PRINTOUT_COLORS.muted};
    margin-bottom: 6pt;
  }
  .legend-item {
    display: inline-flex;
    align-items: center;
    gap: 3.5pt;
  }
  .status-box {
    display: inline-block;
    width: 11pt;
    height: 11pt;
    line-height: 10pt;
    text-align: center;
    font-size: 8.5pt;
    font-weight: 700;
    border-radius: 1.5pt;
  }
  .status-ok {
    border: 0.75pt solid ${PRINTOUT_COLORS.okBorder};
    background-color: ${PRINTOUT_COLORS.okBg};
    color: ${PRINTOUT_COLORS.okText};
  }
  .status-missing {
    border: 0.75pt solid ${PRINTOUT_COLORS.dangerBorder};
    background-color: ${PRINTOUT_COLORS.dangerBg};
    color: transparent;
  }
  .tick-box {
    display: inline-block;
    width: 11pt;
    height: 11pt;
    border-radius: 1.5pt;
    border: 0.8pt solid ${PRINTOUT_COLORS.borderStrong};
    background-color: #ffffff;
  }
  .missing-tag {
    display: inline-block;
    padding: 0.5pt 4pt;
    margin: 1pt 2pt 1pt 0;
    border-radius: 2pt;
    font-size: 7.2pt;
    font-weight: 600;
    background-color: ${PRINTOUT_COLORS.dangerBg};
    border: 0.5pt solid ${PRINTOUT_COLORS.dangerBorder};
    color: ${PRINTOUT_COLORS.dangerText};
  }
  .all-ok-tag {
    display: inline-block;
    padding: 0.5pt 4pt;
    border-radius: 2pt;
    font-size: 7.2pt;
    font-weight: 600;
    background-color: ${PRINTOUT_COLORS.okBg};
    border: 0.5pt solid ${PRINTOUT_COLORS.okBorder};
    color: ${PRINTOUT_COLORS.okText};
  }
  table.boarding {
    width: 100%;
    border-collapse: collapse;
    table-layout: fixed;
  }
  table.boarding th {
    background-color: ${PRINTOUT_COLORS.softBg};
    color: ${PRINTOUT_COLORS.text};
    font-weight: 700;
    font-size: 7.5pt;
    text-align: left;
    padding: 3.5pt 4pt;
    border: 0.5pt solid ${PRINTOUT_COLORS.border};
    vertical-align: bottom;
    overflow-wrap: break-word;
  }
  table.boarding td {
    padding: 3.5pt 4pt;
    border: 0.5pt solid ${PRINTOUT_COLORS.border};
    font-size: 8.5pt;
    vertical-align: middle;
    overflow-wrap: break-word;
  }
  table.boarding th.center,
  table.boarding td.center {
    text-align: center;
  }
  .nowrap {
    white-space: nowrap;
  }
`;

function BoardingSheet({
  letterhead,
  turnusName,
  generatedAtLabel,
  showOddil,
  model,
  group,
  pageBreak,
}: {
  letterhead: Letterhead;
  turnusName: string;
  generatedAtLabel: string;
  showOddil: boolean;
  model: NastupniListinaModel;
  group: NastupniBoardingGroup;
  pageBreak: boolean;
}) {
  const isCompact = model.checklistMode === 'compact';
  const widths = computeColumnWidths(model.columns, showOddil, isCompact);

  return (
    <section className={pageBreak ? 'sheet page-break' : 'sheet'} data-boarding-group={group.id}>
      <PrintoutHeader
        letterhead={letterhead}
        title={group.label === null ? 'Nástupní listina' : `Nástupní listina - ${group.label}`}
        meta={
          <>
            <div>
              <strong>{turnusName}</strong>
              {' · '}
              {group.total} účastníků (kompletní {group.completeCount} / {group.total})
            </div>
            <div>Vygenerováno {generatedAtLabel}</div>
          </>
        }
      />

      <div className="legend">
        <span className="legend-item">
          <span className="status-box status-ok">✓</span>
          <span>vyřízeno</span>
        </span>
        <span className="legend-item">
          <span className="status-box status-missing" />
          <span>chybí - vyřešit při nástupu</span>
        </span>
        <span className="legend-item">
          <span className="tick-box" />
          <span>odškrtne vedoucí při nástupu</span>
        </span>
      </div>

      {group.participants.length === 0 ? (
        <p style={{ padding: '18pt 0', textAlign: 'center', color: PRINTOUT_COLORS.muted, fontStyle: 'italic' }}>
          Pro toto nástupní místo nejsou přihlášeni žádní účastníci.
        </p>
      ) : (
        <table className="boarding" data-checklist-mode={model.checklistMode}>
          <thead>
            <tr>
              <th className="center nowrap" style={{ width: widths.index }}>
                #
              </th>
              <th style={{ width: widths.participant }}>Příjmení a jméno</th>
              {showOddil ? <th style={{ width: widths.oddil }}>Oddíl</th> : null}
              <th style={{ width: widths.guardian }}>Zákonný zástupce</th>
              <th style={{ width: widths.phone }}>Telefon</th>
              {isCompact ? (
                <th style={{ width: widths.missing }}>Chybí</th>
              ) : (
                model.columns.map((column, index) => (
                  <th
                    key={column.key}
                    className="center"
                    data-checklist-col={column.key}
                    style={{ width: widths.checklist[index] }}
                  >
                    {column.label}
                  </th>
                ))
              )}
              <th className="center nowrap" style={{ width: widths.checkin }}>
                Nástup
              </th>
              <th className="center nowrap" style={{ width: widths.bezinfekcnost }}>
                Bezinfekčnost
              </th>
            </tr>
          </thead>
          <tbody>
            {group.participants.map((row, index) => (
              <tr key={row.id}>
                <td className="center tabular" style={{ color: PRINTOUT_COLORS.subtle }}>
                  {index + 1}
                </td>
                <td>
                  <strong>{row.lastName}</strong> {row.firstName}
                </td>
                {showOddil ? <td>{row.oddilName ?? '-'}</td> : null}
                <td>{row.guardianName}</td>
                <td className="tabular">{row.guardianPhone ?? '-'}</td>
                {isCompact ? (
                  <td>
                    {row.missingLabels.length === 0 ? (
                      <span className="all-ok-tag">✓ Vše OK</span>
                    ) : (
                      row.statuses
                        .filter(({ done }) => !done)
                        .map((status) => (
                          <span key={status.key} className="missing-tag">
                            {status.label}
                          </span>
                        ))
                    )}
                  </td>
                ) : (
                  row.statuses.map((status) => (
                    <td key={status.key} className="center">
                      <span className={status.done ? 'status-box status-ok' : 'status-box status-missing'}>
                        {status.done ? '✓' : ''}
                      </span>
                    </td>
                  ))
                )}
                <td className="center" data-checkin-box="nastup">
                  <span className="tick-box" />
                </td>
                <td className="center" data-checkin-box="bezinfekcnost">
                  <span className="tick-box" />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <div style={{ flex: 1 }} />
      <PrintoutFooter letterhead={letterhead} />
    </section>
  );
}

// Operational boarding sheet (Nástupní listina): landscape A4 grouped by boarding place with page breaks,
// dynamic checklist columns (<=5 columns or compact "Chybí" fallback), Oddíl, Guardian phone, and 2 blank
// pen check-in boxes. Never contains clinical text.
export function NastupniListinaDocument({
  letterhead,
  turnusName,
  generatedAtLabel,
  showOddil,
  model,
}: NastupniListinaProps & { letterhead: Letterhead }) {
  return (
    <LandscapePrintoutLayout title={`Nástupní listina - ${turnusName}`} extraStyles={STYLES}>
      {model.groups.map((group, index) => (
        <BoardingSheet
          key={group.id}
          letterhead={letterhead}
          turnusName={turnusName}
          generatedAtLabel={generatedAtLabel}
          showOddil={showOddil}
          model={model}
          group={group}
          pageBreak={index > 0}
        />
      ))}
    </LandscapePrintoutLayout>
  );
}
