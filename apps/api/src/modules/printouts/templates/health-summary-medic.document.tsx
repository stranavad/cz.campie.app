import type { MedicCriticalRow, MedicHealthCard, MedicHealthSummaryModel } from '@repo/schema/printouts';
import { czechDate } from '@repo/schema/shared';

import type { Letterhead } from '../../../core/documents/document-layout.tsx';
import {
  ALLERGY_KIND_LABELS,
  formatHealthStatusLabel,
  formatInsurerLabel,
  formatMedicationAdminLabel,
  SWIMMER_LABELS,
} from './clinical-labels.ts';
import { PortraitPrintoutLayout, PRINTOUT_COLORS, PrintoutFooter, PrintoutHeader } from './printout-layout.tsx';

export interface HealthSummaryMedicDocumentProps {
  readonly turnusName: string;
  readonly turnusDatesLabel: string;
  readonly generatedAtLabel: string;
  readonly model: MedicHealthSummaryModel;
}

const STYLES = `
  .stats-grid {
    display: grid;
    grid-template-columns: repeat(5, 1fr);
    gap: 5pt;
    margin-bottom: 10pt;
  }
  .stat-box {
    border: 0.75pt solid ${PRINTOUT_COLORS.border};
    border-radius: 3pt;
    padding: 5pt 6pt;
    background-color: ${PRINTOUT_COLORS.softBg};
  }
  .stat-label {
    font-size: 7pt;
    color: ${PRINTOUT_COLORS.muted};
    text-transform: uppercase;
    letter-spacing: 0.03em;
  }
  .stat-value {
    font-size: 13pt;
    font-weight: 700;
    margin-top: 1pt;
  }
  .section-heading {
    font-size: 11.5pt;
    font-weight: 700;
    margin: 0 0 6pt;
    padding-bottom: 3pt;
    border-bottom: 1pt solid ${PRINTOUT_COLORS.borderStrong};
    break-after: avoid;
  }
  .group-heading {
    font-size: 10.5pt;
    font-weight: 700;
    margin: 10pt 0 5pt;
    padding: 3pt 6pt;
    background-color: ${PRINTOUT_COLORS.softBg};
    border-left: 2.5pt solid ${PRINTOUT_COLORS.borderStrong};
    break-after: avoid;
  }
  table.critical {
    width: 100%;
    border-collapse: collapse;
    table-layout: fixed;
    margin-bottom: 10pt;
  }
  table.critical th {
    background-color: ${PRINTOUT_COLORS.softBg};
    border: 0.5pt solid ${PRINTOUT_COLORS.border};
    padding: 3.5pt 4pt;
    font-size: 7.5pt;
    text-align: left;
  }
  table.critical td {
    border: 0.5pt solid ${PRINTOUT_COLORS.border};
    padding: 3.5pt 4pt;
    font-size: 8pt;
    vertical-align: top;
    overflow-wrap: anywhere;
  }
  .badge {
    display: inline-block;
    padding: 1pt 4pt;
    border-radius: 2pt;
    font-size: 7pt;
    font-weight: 700;
    margin-right: 3pt;
    margin-bottom: 2pt;
  }
  .badge-danger {
    background-color: ${PRINTOUT_COLORS.dangerBg};
    border: 0.5pt solid ${PRINTOUT_COLORS.dangerBorder};
    color: ${PRINTOUT_COLORS.dangerText};
  }
  .badge-warning {
    background-color: ${PRINTOUT_COLORS.warningBg};
    border: 0.5pt solid ${PRINTOUT_COLORS.warningBorder};
    color: ${PRINTOUT_COLORS.warningText};
  }
  .badge-neutral {
    background-color: ${PRINTOUT_COLORS.softBg};
    border: 0.5pt solid ${PRINTOUT_COLORS.border};
    color: ${PRINTOUT_COLORS.muted};
  }
  .card {
    border: 0.75pt solid ${PRINTOUT_COLORS.border};
    border-radius: 4pt;
    padding: 7pt 8pt;
    margin-bottom: 8pt;
    break-inside: avoid;
  }
  .card-critical {
    border-color: ${PRINTOUT_COLORS.dangerBorder};
  }
  .card-header {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 8pt;
    padding-bottom: 4pt;
    margin-bottom: 5pt;
    border-bottom: 0.5pt solid ${PRINTOUT_COLORS.rule};
  }
  .card-name {
    font-size: 10.5pt;
    font-weight: 700;
  }
  .card-meta {
    font-size: 8pt;
    color: ${PRINTOUT_COLORS.muted};
  }
  .emergency-strip {
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    gap: 3pt 10pt;
    padding: 4pt 6pt;
    margin-bottom: 5pt;
    background-color: ${PRINTOUT_COLORS.softBg};
    border-radius: 2pt;
    font-size: 8pt;
  }
  .alert-box {
    padding: 4pt 6pt;
    margin-bottom: 4pt;
    border-radius: 2pt;
    font-size: 8.2pt;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  .alert-danger {
    background-color: ${PRINTOUT_COLORS.dangerBg};
    border: 0.75pt solid ${PRINTOUT_COLORS.dangerBorder};
    color: ${PRINTOUT_COLORS.dangerText};
  }
  .detail-row {
    display: flex;
    gap: 6pt;
    padding: 2pt 0;
    border-bottom: 0.5pt solid ${PRINTOUT_COLORS.rule};
    font-size: 8.2pt;
  }
  .detail-label {
    flex: 0 0 34mm;
    color: ${PRINTOUT_COLORS.muted};
    font-weight: 600;
  }
  .detail-value {
    flex: 1;
    min-width: 0;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
`;

function CriticalTableRow({ row }: { row: MedicCriticalRow }) {
  return (
    <tr data-critical-participant={row.id}>
      <td>
        <strong>{row.lastName}</strong> {row.firstName}
        {row.oddilName === null ? null : (
          <div style={{ fontSize: '7.2pt', color: PRINTOUT_COLORS.muted }}>{row.oddilName}</div>
        )}
      </td>
      <td>
        {row.hasEpipen ? (
          <span className="badge badge-danger" data-epipen="true">
            EpiPen
          </span>
        ) : null}
        {row.hasCave ? (
          <span className="badge badge-danger" data-cave="true">
            CAVE
          </span>
        ) : null}
        {row.cave === null ? null : <div style={{ whiteSpace: 'pre-wrap' }}>{row.cave}</div>}
        {!row.hasEpipen && !row.hasCave ? '-' : null}
      </td>
      <td>
        {row.allergies.length === 0 ? (
          '-'
        ) : (
          <ul>
            {row.allergies.map((allergy) => (
              <li key={allergy.kind}>
                <strong>{ALLERGY_KIND_LABELS[allergy.kind]}:</strong> {allergy.value}
              </li>
            ))}
          </ul>
        )}
      </td>
      <td>
        {row.medications.length === 0 ? (
          '-'
        ) : (
          <ul>
            {row.medications.map((med, index) => (
              <li key={`${med.name}-${index}`}>
                <strong>{med.name}</strong> ({med.dosage}) - {formatMedicationAdminLabel(med.selfAdminister)}
              </li>
            ))}
          </ul>
        )}
      </td>
      <td>
        {row.dietRestrictions === null ? null : (
          <div>
            <strong>Dieta:</strong> {row.dietRestrictions}
          </div>
        )}
        {row.isNonSwimmer ? (
          <span className="badge badge-warning" data-non-swimmer="true">
            Neplavec
          </span>
        ) : null}
        {row.dietRestrictions === null && !row.isNonSwimmer ? '-' : null}
      </td>
    </tr>
  );
}

function ParticipantHealthCard({ card }: { card: MedicHealthCard }) {
  const isCritical = card.hasEpipen || card.cave !== null;
  const guardianSummary =
    card.guardians.length === 0
      ? 'neuvedeno'
      : card.guardians
          .map((guardian) => (guardian.phone === null ? guardian.name : `${guardian.name} (${guardian.phone})`))
          .join(' · ');
  const gpSummary =
    card.gpName === null && card.gpPhone === null
      ? 'neuvedeno'
      : [card.gpName, card.gpPhone].filter((part): part is string => part !== null).join(' · ');

  return (
    <article className={isCritical ? 'card card-critical' : 'card'} data-participant-card={card.id}>
      <div className="card-header">
        <div>
          <span className="card-name">
            {card.lastName} {card.firstName}
          </span>
          <span className="card-meta" style={{ marginLeft: '6pt' }}>
            {card.birthDate === null ? null : `nar. ${czechDate(card.birthDate)}`}
            {card.ageOnStart === null ? null : ` (${card.ageOnStart} let)`}
            {card.oddilName === null ? null : ` · ${card.oddilName}`}
          </span>
        </div>
        <span
          className={
            card.status === 'filled' && card.source !== 'paper' ? 'badge badge-neutral' : 'badge badge-warning'
          }
        >
          {formatHealthStatusLabel(card.status, card.source)}
        </span>
      </div>

      <div className="emergency-strip">
        <div>
          <strong>Rodné číslo:</strong> <span className="tabular">{card.birthNumber ?? 'neuvedeno'}</span>
        </div>
        <div>
          <strong>Pojišťovna:</strong> {formatInsurerLabel(card.insurer)}
        </div>
        <div>
          <strong>Dětský lékař:</strong> {gpSummary}
        </div>
        <div>
          <strong>Zákonní zástupci:</strong> {guardianSummary}
        </div>
      </div>

      {card.hasEpipen ? (
        <div className="alert-box alert-danger" data-card-epipen="true">
          <strong>EPIPEN:</strong> Dítě má u sebe pohotovostní adrenalinové pero.
        </div>
      ) : null}

      {card.cave === null ? null : (
        <div className="alert-box alert-danger">
          <strong>CAVE (život ohrožující stav):</strong> {card.cave}
        </div>
      )}

      <div className="detail-row">
        <span className="detail-label">Plavec / pomočování</span>
        <span className="detail-value">
          {card.swimmer === null ? 'neuvedeno' : SWIMMER_LABELS[card.swimmer]}
          {card.bedwetting === true ? ' · Noční pomočování: Ano' : ''}
        </span>
      </div>

      {card.allergies.length > 0 ? (
        <div className="detail-row">
          <span className="detail-label">Alergie</span>
          <span className="detail-value">
            {card.allergies.map((allergy) => `${ALLERGY_KIND_LABELS[allergy.kind]}: ${allergy.value}`).join(' | ')}
          </span>
        </div>
      ) : null}

      {card.dietRestrictions !== null ? (
        <div className="detail-row">
          <span className="detail-label">Dieta a strava</span>
          <span className="detail-value">{card.dietRestrictions}</span>
        </div>
      ) : null}

      {card.medications.length > 0 ? (
        <div className="detail-row">
          <span className="detail-label">Pravidelné léky</span>
          <span className="detail-value">
            <ul>
              {card.medications.map((med, index) => (
                <li key={`${med.name}-${index}`}>
                  <strong>{med.name}</strong> - {med.dosage}
                  {med.purpose !== null && med.purpose !== '' ? ` (${med.purpose})` : ''} ·{' '}
                  <em>{formatMedicationAdminLabel(med.selfAdminister)}</em>
                </li>
              ))}
            </ul>
          </span>
        </div>
      ) : null}

      {card.chronicConditions !== null ? (
        <div className="detail-row">
          <span className="detail-label">Chronické potíže</span>
          <span className="detail-value">{card.chronicConditions}</span>
        </div>
      ) : null}

      {card.psychologicalNotes !== null ? (
        <div className="detail-row">
          <span className="detail-label">Psychika a chování</span>
          <span className="detail-value">{card.psychologicalNotes}</span>
        </div>
      ) : null}

      {card.additionalInfo !== null ? (
        <div className="detail-row">
          <span className="detail-label">Další informace</span>
          <span className="detail-value">{card.additionalInfo}</span>
        </div>
      ) : null}

      {card.customAnswers.map((entry, index) => (
        <div key={`${entry.label}-${index}`} className="detail-row">
          <span className="detail-label">{entry.label}</span>
          <span className="detail-value">{entry.value}</span>
        </div>
      ))}

      {card.registrationHealthNote !== null ? (
        <div className="detail-row">
          <span className="detail-label">Poznámka z přihlášky</span>
          <span className="detail-value">{card.registrationHealthNote}</span>
        </div>
      ) : null}

      {card.registrationOtherHealthAnswers.map((entry, index) => (
        <div key={`reg-${entry.label}-${index}`} className="detail-row">
          <span className="detail-label">{entry.label}</span>
          <span className="detail-value">{entry.value}</span>
        </div>
      ))}
    </article>
  );
}

// Zdravotní přehled pro zdravotníka (A4 portrait): Page 1 "Kritické stavy" summary table + record completion
// counts, followed by complete per-Participant health cards including birthNumber, insurer, GP, Guardian
// emergency phones, all standard & custom Health record answers, and registration healthNote.
export function HealthSummaryMedicDocument({
  letterhead,
  turnusName,
  turnusDatesLabel,
  generatedAtLabel,
  model,
}: HealthSummaryMedicDocumentProps & { letterhead: Letterhead }) {
  return (
    <PortraitPrintoutLayout title={`Zdravotní přehled pro zdravotníka - ${turnusName}`} extraStyles={STYLES}>
      <PrintoutHeader
        letterhead={letterhead}
        title="Zdravotní přehled pro zdravotníka"
        meta={
          <>
            <div>
              <strong>{turnusName}</strong> ({turnusDatesLabel})
            </div>
            <div>Vygenerováno {generatedAtLabel}</div>
          </>
        }
      />

      <section data-section="critical-summary">
        <h2 className="section-heading">Kritické stavy a souhrn turnusu</h2>

        <div className="stats-grid">
          <div className="stat-box">
            <div className="stat-label">Přihlášených dětí</div>
            <div className="stat-value tabular">{model.stats.total}</div>
          </div>
          <div className="stat-box">
            <div className="stat-label">Vyplněno online</div>
            <div className="stat-value tabular">{model.stats.filledDigital}</div>
          </div>
          <div className="stat-box">
            <div className="stat-label">Na papíře</div>
            <div className="stat-value tabular">{model.stats.filledPaper}</div>
          </div>
          <div className="stat-box">
            <div className="stat-label">Rozpracováno</div>
            <div className="stat-value tabular">{model.stats.inProgress}</div>
          </div>
          <div className="stat-box">
            <div className="stat-label">Nevyplněno</div>
            <div className="stat-value tabular">{model.stats.notDone}</div>
          </div>
        </div>

        {model.criticalRows.length === 0 ? (
          <p style={{ padding: '14pt 0', color: PRINTOUT_COLORS.muted, fontStyle: 'italic' }}>
            V tomto turnusu nejsou evidovány žádné kritické zdravotní stavy, alergie, léky, diety ani neplavci.
          </p>
        ) : (
          <table className="critical">
            <thead>
              <tr>
                <th style={{ width: '18%' }}>Účastník</th>
                <th style={{ width: '24%' }}>CAVE / EpiPen</th>
                <th style={{ width: '21%' }}>Alergie</th>
                <th style={{ width: '22%' }}>Pravidelné léky</th>
                <th style={{ width: '15%' }}>Dieta / Plavec</th>
              </tr>
            </thead>
            <tbody>
              {model.criticalRows.map((row) => (
                <CriticalTableRow key={row.id} row={row} />
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="page-break" data-section="participant-details">
        <h2 className="section-heading">Zdravotní karty účastníků</h2>
        {model.stats.total === 0 ? (
          <p style={{ padding: '14pt 0', color: PRINTOUT_COLORS.muted, fontStyle: 'italic' }}>
            V tomto turnusu nejsou žádní přihlášení účastníci.
          </p>
        ) : (
          model.sections.map((section) => (
            <div key={section.id} data-medic-section={section.id}>
              {section.title === null ? null : <h3 className="group-heading">{section.title}</h3>}
              {section.participants.length === 0 ? (
                <p style={{ padding: '6pt 0', color: PRINTOUT_COLORS.muted, fontStyle: 'italic' }}>
                  V této skupině nejsou žádní účastníci.
                </p>
              ) : (
                section.participants.map((card) => <ParticipantHealthCard key={card.id} card={card} />)
              )}
            </div>
          ))
        )}
      </section>

      <PrintoutFooter letterhead={letterhead} />
    </PortraitPrintoutLayout>
  );
}
