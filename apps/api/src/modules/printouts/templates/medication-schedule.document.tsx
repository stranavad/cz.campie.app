import { MEDICATION_TIME_SLOTS, type MedicationScheduleModel } from '@repo/schema/printouts';

import type { Letterhead } from '../../../core/documents/document-layout.tsx';
import { LandscapePrintoutLayout, PRINTOUT_COLORS, PrintoutFooter, PrintoutHeader } from './printout-layout.tsx';

export interface MedicationScheduleDocumentProps {
  readonly turnusName: string;
  readonly turnusDatesLabel: string;
  readonly generatedAtLabel: string;
  readonly model: MedicationScheduleModel;
}

const STYLES = `
  .section-bar {
    font-size: 9.5pt;
    font-weight: 700;
    margin: 8pt 0 4pt;
    padding: 3pt 6pt;
    background-color: ${PRINTOUT_COLORS.softBg};
    border-left: 2.5pt solid ${PRINTOUT_COLORS.borderStrong};
    break-after: avoid;
  }
  table.meds {
    width: 100%;
    border-collapse: collapse;
    table-layout: fixed;
    margin-bottom: 6pt;
  }
  table.meds th {
    background-color: ${PRINTOUT_COLORS.softBg};
    border: 0.5pt solid ${PRINTOUT_COLORS.border};
    padding: 2.5pt 2pt;
    font-size: 7pt;
    text-align: left;
    vertical-align: bottom;
  }
  table.meds td {
    border: 0.5pt solid ${PRINTOUT_COLORS.border};
    padding: 2pt 2.5pt;
    font-size: 7.8pt;
    vertical-align: middle;
    overflow-wrap: anywhere;
  }
  table.meds tbody.med-block {
    break-inside: avoid;
  }
  .day-head {
    text-align: center;
    font-size: 6.5pt;
    line-height: 1.15;
    padding: 2pt 1pt;
  }
  .day-weekday {
    display: block;
    font-weight: 400;
    color: ${PRINTOUT_COLORS.muted};
  }
  .slot-cell {
    text-align: center;
    font-weight: 700;
    font-size: 7pt;
    color: ${PRINTOUT_COLORS.muted};
    background-color: ${PRINTOUT_COLORS.softBg};
    height: 11pt;
  }
  .legend {
    margin-top: 6pt;
    font-size: 7.5pt;
    color: ${PRINTOUT_COLORS.muted};
  }
`;

// Landscape A4 Rozpis podávání léků: strictly Registered Participants with medications where
// `selfAdminister === false`, grouped alphabetically or by Oddíl, with a blank R / P / V / N sign-off grid
// across the Turnus days.
export function MedicationScheduleDocument({
  letterhead,
  turnusName,
  turnusDatesLabel,
  generatedAtLabel,
  model,
}: MedicationScheduleDocumentProps & { letterhead: Letterhead }) {
  return (
    <LandscapePrintoutLayout title={`Rozpis podávání léků - ${turnusName}`} extraStyles={STYLES}>
      <PrintoutHeader
        letterhead={letterhead}
        title="Rozpis podávání léků"
        meta={
          <>
            <div>
              <strong>{turnusName}</strong> ({turnusDatesLabel})
            </div>
            <div className="tabular">
              {model.participantCount} účastníků · {model.medicationCount} léků podávaných zdravotníkem · Vygenerováno{' '}
              {generatedAtLabel}
            </div>
          </>
        }
      />

      {model.sections.length === 0 ? (
        <p style={{ padding: '20pt 0', color: PRINTOUT_COLORS.muted, fontStyle: 'italic' }}>
          V tomto turnusu nejsou evidovány žádné léky podávané zdravotníkem.
        </p>
      ) : (
        model.sections.map((section) => (
          <section key={section.id} data-med-section={section.id}>
            {section.title === null ? null : <h2 className="section-bar">{section.title}</h2>}
            <table className="meds">
              <thead>
                <tr>
                  <th style={{ width: '15%' }}>Účastník / Oddíl</th>
                  <th style={{ width: '21%' }}>Lék, dávkování a účel</th>
                  <th style={{ width: '3%', textAlign: 'center' }}>Čas</th>
                  {model.days.map((day) => (
                    <th key={day.date} className="day-head" data-turnus-day={day.date}>
                      <span>{day.shortDate}</span>
                      <span className="day-weekday">{day.weekday}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              {section.rows.map((row, rowIndex) => (
                <tbody
                  key={`${row.participantId}-${row.medication.name}-${rowIndex}`}
                  className="med-block"
                  data-med-row={`${row.participantId}:${row.medication.name}`}
                >
                  {MEDICATION_TIME_SLOTS.map((slot, slotIndex) => (
                    <tr key={slot}>
                      {slotIndex === 0 ? (
                        <>
                          <td rowSpan={MEDICATION_TIME_SLOTS.length} style={{ verticalAlign: 'top' }}>
                            <strong>{row.lastName}</strong> {row.firstName}
                            {row.oddilName === null ? null : (
                              <div style={{ fontSize: '7pt', color: PRINTOUT_COLORS.muted }}>{row.oddilName}</div>
                            )}
                          </td>
                          <td rowSpan={MEDICATION_TIME_SLOTS.length} style={{ verticalAlign: 'top' }}>
                            <strong>{row.medication.name}</strong>
                            <div>{row.medication.dosage}</div>
                            {row.medication.purpose !== null && row.medication.purpose !== '' ? (
                              <div style={{ fontSize: '7pt', color: PRINTOUT_COLORS.muted }}>
                                {row.medication.purpose}
                              </div>
                            ) : null}
                          </td>
                        </>
                      ) : null}
                      <td className="slot-cell" data-slot={slot}>
                        {slot}
                      </td>
                      {model.days.map((day) => (
                        <td key={day.date} />
                      ))}
                    </tr>
                  ))}
                </tbody>
              ))}
            </table>
          </section>
        ))
      )}

      <p className="legend">
        Legenda časů podání: <strong>R</strong> = ráno · <strong>P</strong> = poledne · <strong>V</strong> = večer ·{' '}
        <strong>N</strong> = noc. Zdravotník po podání dávky zapíše iniciály nebo značku. Obsahuje pouze léky, které
        podává zdravotník (léky, které si dítě bere samo, nejsou v rozpisu uvedeny).
      </p>

      <PrintoutFooter letterhead={letterhead} />
    </LandscapePrintoutLayout>
  );
}
