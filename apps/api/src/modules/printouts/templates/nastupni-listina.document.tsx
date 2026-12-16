import type { NastupniBoardingGroup, NastupniListinaModel } from '@repo/schema/printouts';

import type { Letterhead } from '../../../core/documents/document-layout.tsx';
import { LandscapePrintoutLayout, PRINTOUT_COLORS, PrintoutFooter, PrintoutHeader } from './printout-layout.tsx';

export interface NastupniListinaProps {
  readonly turnusName: string;
  readonly generatedAtLabel: string;
  readonly showOddil: boolean;
  readonly model: NastupniListinaModel;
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
    overflow-wrap: anywhere;
  }
  table.boarding td {
    padding: 3.5pt 4pt;
    border: 0.5pt solid ${PRINTOUT_COLORS.border};
    font-size: 8.5pt;
    vertical-align: middle;
    overflow-wrap: anywhere;
  }
  .center { text-align: center; }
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
              <th className="center" style={{ width: '3.5%' }}>
                #
              </th>
              <th style={{ width: showOddil ? '16%' : '19%' }}>Příjmení a jméno</th>
              {showOddil ? <th style={{ width: '10%' }}>Oddíl</th> : null}
              <th style={{ width: showOddil ? '15%' : '17%' }}>Zákonný zástupce</th>
              <th style={{ width: '11.5%' }}>Telefon</th>
              {isCompact ? (
                <th style={{ width: showOddil ? '31%' : '36%' }}>Chybí</th>
              ) : (
                model.columns.map((column) => (
                  <th key={column.key} className="center" data-checklist-col={column.key}>
                    {column.label}
                  </th>
                ))
              )}
              <th className="center" style={{ width: '6.5%' }}>
                Nástup
              </th>
              <th className="center" style={{ width: '6.5%' }}>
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
