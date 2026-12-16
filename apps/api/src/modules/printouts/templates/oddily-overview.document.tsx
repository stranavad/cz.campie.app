import type { OddilOverviewColumn, OddilyOverviewModel } from '@repo/schema/printouts';

import type { Letterhead } from '../../../core/documents/document-layout.tsx';
import { LandscapePrintoutLayout, PRINTOUT_COLORS, PrintoutFooter, PrintoutHeader } from './printout-layout.tsx';

export interface OddilyOverviewDocumentProps {
  readonly turnusName: string;
  readonly generatedAtLabel: string;
  readonly model: OddilyOverviewModel;
}

const STYLES = `
  .grid-row {
    display: flex;
    gap: 8pt;
    align-items: flex-start;
  }
  .oddil-col {
    flex: 1;
    min-width: 0;
  }
  .oddil-col-divided {
    padding-left: 8pt;
    border-left: 0.5pt solid ${PRINTOUT_COLORS.rule};
  }
  .oddil-title {
    font-size: 12pt;
    font-weight: 700;
    padding-bottom: 2.5pt;
    margin-bottom: 3pt;
  }
  .oddil-vedouci {
    font-size: 8pt;
    color: ${PRINTOUT_COLORS.muted};
    margin-bottom: 3pt;
  }
  .oddil-stats {
    display: flex;
    flex-wrap: wrap;
    gap: 6pt;
    font-size: 8pt;
    color: ${PRINTOUT_COLORS.muted};
    margin-bottom: 6pt;
  }
  .member-row {
    display: flex;
    align-items: baseline;
    gap: 4pt;
    padding: 2pt 0;
    border-bottom: 0.5pt dotted ${PRINTOUT_COLORS.border};
    font-size: 9pt;
  }
  .member-index {
    min-width: 14pt;
    text-align: right;
    font-size: 7.5pt;
    color: ${PRINTOUT_COLORS.subtle};
  }
  .unassigned-bar {
    margin-top: 10pt;
    padding: 5pt 7pt;
    border-radius: 2pt;
    background-color: ${PRINTOUT_COLORS.softBg};
    border: 0.5pt solid ${PRINTOUT_COLORS.border};
    font-size: 8pt;
    color: ${PRINTOUT_COLORS.muted};
  }
`;

function formatAgeSummary(column: OddilOverviewColumn): string {
  const { minAge, maxAge, averageAge } = column.stats;

  if (minAge === null || maxAge === null) {
    return '-';
  }

  const range = minAge === maxAge ? `${minAge} let` : `${minAge}-${maxAge} let`;

  if (averageAge === null) {
    return range;
  }

  return `${range} (Ø ${averageAge.toFixed(1).replace('.', ',')})`;
}

function genderSymbol(gender: 'boy' | 'girl' | null): string {
  if (gender === 'boy') {
    return '♂';
  }

  if (gender === 'girl') {
    return '♀';
  }

  return '?';
}

function genderColor(gender: 'boy' | 'girl' | null): string {
  if (gender === 'boy') {
    return PRINTOUT_COLORS.male;
  }

  if (gender === 'girl') {
    return PRINTOUT_COLORS.female;
  }

  return PRINTOUT_COLORS.subtle;
}

function OddilColumn({
  column,
  accentColour,
  withDivider,
}: {
  column: OddilOverviewColumn;
  accentColour: string;
  withDivider: boolean;
}) {
  return (
    <section className={withDivider ? 'oddil-col oddil-col-divided' : 'oddil-col'} data-oddil-column={column.id}>
      <h2 className="oddil-title" style={{ borderBottom: `1.5pt solid ${accentColour}` }}>
        {column.name}
      </h2>

      {column.vedouciNames.length > 0 ? (
        <div className="oddil-vedouci">Vedoucí: {column.vedouciNames.join(', ')}</div>
      ) : null}

      <div className="oddil-stats tabular">
        <strong style={{ color: PRINTOUT_COLORS.text }}>{column.stats.total}</strong>
        <span>
          <span style={{ color: PRINTOUT_COLORS.male, fontWeight: 700 }}>{column.stats.boys}♂</span>
          {' / '}
          <span style={{ color: PRINTOUT_COLORS.female, fontWeight: 700 }}>{column.stats.girls}♀</span>
        </span>
        <span>{formatAgeSummary(column)}</span>
      </div>

      {column.participants.length === 0 ? (
        <p style={{ fontSize: '8pt', color: PRINTOUT_COLORS.subtle, fontStyle: 'italic' }}>Bez zařazených dětí</p>
      ) : (
        <ol>
          {column.participants.map((child, index) => (
            <li key={child.id} className="member-row avoid-break">
              <span className="member-index tabular">{index + 1}.</span>
              <span style={{ flex: 1, minWidth: 0 }}>
                <strong>{child.lastName}</strong> {child.firstName}
              </span>
              <span className="tabular" style={{ whiteSpace: 'nowrap' }}>
                <span style={{ color: genderColor(child.gender), fontWeight: 700 }}>{genderSymbol(child.gender)}</span>{' '}
                {child.ageOnStart ?? '-'}
              </span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

// Operational Oddíly noticeboard overview: landscape A4, one column per Oddíl in board order with assigned
// Vedoucí names, counts, X♂ / Y♀, min-max + average age, and Czech-sorted Participants. Wraps cleanly into
// multi-row grids across pages when a Turnus has more than 6 Oddíly.
export function OddilyOverviewDocument({
  letterhead,
  turnusName,
  generatedAtLabel,
  model,
}: OddilyOverviewDocumentProps & { letterhead: Letterhead }) {
  return (
    <LandscapePrintoutLayout title={`Přehled oddílů - ${turnusName}`} extraStyles={STYLES}>
      {model.pages.length === 0 ? (
        <>
          <PrintoutHeader
            letterhead={letterhead}
            title="Přehled oddílů"
            meta={
              <>
                <div>
                  <strong>{turnusName}</strong>
                </div>
                <div>Vygenerováno {generatedAtLabel}</div>
              </>
            }
          />
          <p style={{ padding: '20pt 0', color: PRINTOUT_COLORS.muted, fontStyle: 'italic' }}>
            V tomto turnusu zatím nejsou vytvořené žádné oddíly.
          </p>
          <PrintoutFooter letterhead={letterhead} />
        </>
      ) : (
        model.pages.map((page, pageIndex) => (
          <div key={pageIndex} className={pageIndex > 0 ? 'page-break' : undefined} data-oddily-page={pageIndex + 1}>
            <PrintoutHeader
              letterhead={letterhead}
              title="Přehled oddílů"
              meta={
                <>
                  <div>
                    <strong>{turnusName}</strong>
                    {model.pages.length > 1 ? ` · strana ${pageIndex + 1} / ${model.pages.length}` : ''}
                  </div>
                  <div>Vygenerováno {generatedAtLabel}</div>
                </>
              }
            />

            <div className="grid-row">
              {page.map((column, colIndex) => (
                <OddilColumn
                  key={column.id}
                  column={column}
                  accentColour={letterhead.accentColour}
                  withDivider={colIndex > 0}
                />
              ))}
            </div>

            {pageIndex === model.pages.length - 1 && model.unassigned.length > 0 ? (
              <div className="unassigned-bar">
                <strong>Nezařazení účastníci ({model.unassigned.length}):</strong>{' '}
                {model.unassigned.map(({ lastName, firstName }) => `${lastName} ${firstName}`).join(', ')}
              </div>
            ) : null}

            <PrintoutFooter letterhead={letterhead} />
          </div>
        ))
      )}
    </LandscapePrintoutLayout>
  );
}
