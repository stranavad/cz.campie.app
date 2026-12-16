import type { KartaOddiluModel, KartaOddiluSheet, TurnusDateColumn } from '@repo/schema/printouts';

import type { Letterhead } from '../../../core/documents/document-layout.tsx';
import { LandscapePrintoutLayout, PRINTOUT_COLORS, PrintoutFooter, PrintoutHeader } from './printout-layout.tsx';

export interface KartaOddiluDocumentProps {
  readonly turnusName: string;
  readonly turnusDatesLabel: string;
  readonly generatedAtLabel: string;
  readonly model: KartaOddiluModel;
}

const STYLES = `
  .sheet {
    display: flex;
    flex-direction: column;
    min-height: calc(100vh - 2pt);
  }
  .sheet-subbar {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 10pt;
    font-size: 8.5pt;
    color: ${PRINTOUT_COLORS.muted};
    margin-bottom: 6pt;
  }
  .nefotit-badge {
    display: inline-block;
    padding: 0.5pt 4pt;
    margin-left: 4pt;
    border-radius: 2pt;
    font-size: 7pt;
    font-weight: 700;
    background-color: ${PRINTOUT_COLORS.dangerBg};
    border: 0.5pt solid ${PRINTOUT_COLORS.dangerBorder};
    color: ${PRINTOUT_COLORS.dangerText};
    vertical-align: middle;
  }
  table.karta {
    width: 100%;
    border-collapse: collapse;
    table-layout: fixed;
  }
  table.karta th {
    background-color: ${PRINTOUT_COLORS.softBg};
    color: ${PRINTOUT_COLORS.text};
    font-weight: 700;
    font-size: 7.2pt;
    text-align: left;
    padding: 3pt 3pt;
    border: 0.5pt solid ${PRINTOUT_COLORS.border};
    vertical-align: bottom;
  }
  table.karta td {
    padding: 4pt 3pt;
    border: 0.5pt solid ${PRINTOUT_COLORS.border};
    font-size: 8.5pt;
    vertical-align: middle;
  }
  .center { text-align: center; }
  .day-head {
    text-align: center;
    font-size: 6.8pt;
    line-height: 1.15;
    padding: 2.5pt 1pt;
  }
  .day-weekday {
    font-weight: 400;
    color: ${PRINTOUT_COLORS.muted};
    display: block;
  }
`;

function OddilSheet({
  letterhead,
  turnusName,
  turnusDatesLabel,
  generatedAtLabel,
  sheet,
  days,
  includeGuardianPhones,
  pageBreak,
}: {
  letterhead: Letterhead;
  turnusName: string;
  turnusDatesLabel: string;
  generatedAtLabel: string;
  sheet: KartaOddiluSheet;
  days: readonly TurnusDateColumn[];
  includeGuardianPhones: boolean;
  pageBreak: boolean;
}) {
  return (
    <section className={pageBreak ? 'sheet page-break' : 'sheet'} data-oddil-sheet={sheet.id}>
      <PrintoutHeader
        letterhead={letterhead}
        title={`Karta oddílu - ${sheet.name}`}
        meta={
          <>
            <div>
              <strong>{turnusName}</strong> ({turnusDatesLabel})
            </div>
            <div>Vygenerováno {generatedAtLabel}</div>
          </>
        }
      />

      <div className="sheet-subbar">
        <div>
          {sheet.vedouciNames.length > 0 ? (
            <>
              <strong>Vedoucí:</strong> {sheet.vedouciNames.join(', ')}
            </>
          ) : (
            <span>Vedoucí: nepřiřazeni</span>
          )}
        </div>
        <div className="tabular">
          <strong>{sheet.participants.length}</strong> účastníků
        </div>
      </div>

      {sheet.participants.length === 0 ? (
        <p style={{ padding: '18pt 0', textAlign: 'center', color: PRINTOUT_COLORS.muted, fontStyle: 'italic' }}>
          V tomto oddílu nejsou zařazeni žádní účastníci.
        </p>
      ) : (
        <table className="karta" data-guardian-phones={includeGuardianPhones ? 'included' : 'omitted'}>
          <thead>
            <tr>
              <th className="center" style={{ width: '3%' }}>
                #
              </th>
              <th style={{ width: includeGuardianPhones ? '20%' : '26%' }}>Příjmení a jméno</th>
              <th className="center" style={{ width: '4.5%' }}>
                Věk
              </th>
              {includeGuardianPhones ? (
                <th style={{ width: '12.5%' }} data-col="guardian-phone">
                  Telefon
                </th>
              ) : null}
              {days.map((day) => (
                <th key={day.date} className="day-head" data-turnus-day={day.date}>
                  <span>{day.shortDate}</span>
                  <span className="day-weekday">{day.weekday}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sheet.participants.map((row, index) => (
              <tr key={row.id}>
                <td className="center tabular" style={{ color: PRINTOUT_COLORS.subtle }}>
                  {index + 1}
                </td>
                <td>
                  <strong>{row.lastName}</strong> {row.firstName}
                  {row.nefotit ? (
                    <span className="nefotit-badge" data-nefotit="true">
                      Nefotit
                    </span>
                  ) : null}
                </td>
                <td className="center tabular">{row.ageOnStart ?? '-'}</td>
                {includeGuardianPhones ? <td className="tabular">{row.guardianPhone ?? '-'}</td> : null}
                {days.map((day) => (
                  <td key={day.date} />
                ))}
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

// Operational Karta oddílu: 1 A4 landscape sheet per Oddíl with Oddíl name, assigned Vedoucí, Czech-sorted
// Participants with Age on start, non-clinical Nefotit flag, Turnus daily attendance/bodování grid, and
// optional Guardian phone column strictly when the requesting admin holds Registrations read.
export function KartaOddiluDocument({
  letterhead,
  turnusName,
  turnusDatesLabel,
  generatedAtLabel,
  model,
}: KartaOddiluDocumentProps & { letterhead: Letterhead }) {
  return (
    <LandscapePrintoutLayout title={`Karta oddílu - ${turnusName}`} extraStyles={STYLES}>
      {model.sheets.length === 0 ? (
        <>
          <PrintoutHeader
            letterhead={letterhead}
            title="Karta oddílu"
            meta={
              <>
                <div>
                  <strong>{turnusName}</strong> ({turnusDatesLabel})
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
        model.sheets.map((sheet, index) => (
          <OddilSheet
            key={sheet.id}
            letterhead={letterhead}
            turnusName={turnusName}
            turnusDatesLabel={turnusDatesLabel}
            generatedAtLabel={generatedAtLabel}
            sheet={sheet}
            days={model.days}
            includeGuardianPhones={model.includeGuardianPhones}
            pageBreak={index > 0}
          />
        ))
      )}
    </LandscapePrintoutLayout>
  );
}
