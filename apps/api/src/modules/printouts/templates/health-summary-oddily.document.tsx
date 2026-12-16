import type {
  OddilHealthHandoutModel,
  OddilHealthHandoutParticipant,
  OddilHealthHandoutSheet,
} from '@repo/schema/printouts';
import { czechDate } from '@repo/schema/shared';

import type { Letterhead } from '../../../core/documents/document-layout.tsx';
import {
  ALLERGY_KIND_LABELS,
  formatHealthStatusLabel,
  formatMedicationAdminLabel,
  GENDER_LABELS,
  SWIMMER_LABELS,
} from './clinical-labels.ts';
import {
  CONFIDENTIAL_HEALTH_STAMP,
  PortraitPrintoutLayout,
  PRINTOUT_COLORS,
  PrintoutHeader,
} from './printout-layout.tsx';

export interface HealthSummaryOddilyDocumentProps {
  readonly turnusName: string;
  readonly turnusDatesLabel: string;
  readonly generatedAtLabel: string;
  readonly model: OddilHealthHandoutModel;
}

const STYLES = `
  .confidential-fixed-header {
    position: fixed;
    top: 0;
    left: 0;
    right: 0;
    height: 18pt;
    display: flex;
    align-items: center;
    justify-content: center;
    background-color: ${PRINTOUT_COLORS.dangerBg};
    border: 0.75pt solid ${PRINTOUT_COLORS.dangerBorder};
    color: ${PRINTOUT_COLORS.dangerText};
    font-size: 7.6pt;
    font-weight: 700;
    letter-spacing: 0.02em;
  }
  .confidential-fixed-footer {
    position: fixed;
    bottom: 0;
    left: 0;
    right: 0;
    height: 16pt;
    display: flex;
    align-items: center;
    justify-content: center;
    background-color: ${PRINTOUT_COLORS.paper};
    border-top: 0.75pt solid ${PRINTOUT_COLORS.dangerBorder};
    color: ${PRINTOUT_COLORS.dangerText};
    font-size: 7.4pt;
    font-weight: 700;
  }
  table.page-frame {
    width: 100%;
    border-collapse: collapse;
    border: 0;
  }
  table.page-frame > thead {
    display: table-header-group;
  }
  table.page-frame > tfoot {
    display: table-footer-group;
  }
  table.page-frame > thead td,
  table.page-frame > tfoot td,
  table.page-frame > tbody > tr > td {
    padding: 0;
    border: 0;
  }
  .frame-header-spacer {
    height: 24pt;
  }
  .frame-footer-spacer {
    height: 22pt;
  }
  .sheet {
    display: block;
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
  .child-card {
    border: 0.75pt solid ${PRINTOUT_COLORS.border};
    border-radius: 3pt;
    padding: 6pt 7pt;
    margin-bottom: 6pt;
    break-inside: avoid;
  }
  .child-card-critical {
    border-color: ${PRINTOUT_COLORS.dangerBorder};
  }
  .child-head {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 8pt;
    padding-bottom: 3pt;
    margin-bottom: 4pt;
    border-bottom: 0.5pt solid ${PRINTOUT_COLORS.rule};
  }
  .child-name {
    font-size: 9.8pt;
    font-weight: 700;
  }
  .child-meta {
    font-size: 8pt;
    color: ${PRINTOUT_COLORS.muted};
  }
  .alert-box {
    padding: 3.5pt 6pt;
    margin-bottom: 3.5pt;
    border-radius: 2pt;
    font-size: 8pt;
    background-color: ${PRINTOUT_COLORS.dangerBg};
    border: 0.75pt solid ${PRINTOUT_COLORS.dangerBorder};
    color: ${PRINTOUT_COLORS.dangerText};
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  .warn-line {
    padding: 2.5pt 5pt;
    margin-bottom: 3.5pt;
    border-radius: 2pt;
    font-size: 8pt;
    background-color: ${PRINTOUT_COLORS.warningBg};
    border: 0.5pt solid ${PRINTOUT_COLORS.warningBorder};
    color: ${PRINTOUT_COLORS.warningText};
    font-weight: 600;
  }
  .row {
    display: flex;
    gap: 6pt;
    padding: 1.5pt 0;
    font-size: 8.2pt;
  }
  .row-label {
    flex: 0 0 34mm;
    color: ${PRINTOUT_COLORS.muted};
    font-weight: 600;
  }
  .row-value {
    flex: 1;
    min-width: 0;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
`;

function HandoutChildCard({ child, index }: { child: OddilHealthHandoutParticipant; index: number }) {
  const isCritical = child.hasEpipen || child.cave !== null;
  const metaParts = [
    child.gender === null ? null : GENDER_LABELS[child.gender],
    child.ageOnStart === null ? null : `${child.ageOnStart} let`,
    child.birthDate === null ? null : `nar. ${czechDate(child.birthDate)}`,
  ].filter((part): part is string => part !== null);

  return (
    <article className={isCritical ? 'child-card child-card-critical' : 'child-card'} data-handout-child={child.id}>
      <div className="child-head">
        <div>
          <span className="child-name">
            {index + 1}. {child.lastName} {child.firstName}
          </span>
          {metaParts.length > 0 ? (
            <span className="child-meta" style={{ marginLeft: '6pt' }}>
              ({metaParts.join(', ')})
            </span>
          ) : null}
        </div>
        <span className="child-meta">{formatHealthStatusLabel(child.status, child.source)}</span>
      </div>

      {child.status === 'not_done' ? (
        <div className="warn-line">Zdravotní list není vyplněn - ověřte u zdravotníka.</div>
      ) : child.status === 'in_progress' ? (
        <div className="warn-line">Zdravotní list je rozpracovaný (nedokončený).</div>
      ) : child.source === 'paper' ? (
        <div className="warn-line">Zdravotní list odevzdán na papíře - úplný obsah má zdravotník.</div>
      ) : null}

      {child.hasEpipen ? (
        <div className="alert-box" data-handout-epipen="true">
          <strong>EPIPEN:</strong> Dítě má u sebe adrenalinové pero - ověřte umístění se zdravotníkem.
        </div>
      ) : null}

      {child.cave === null ? null : (
        <div className="alert-box">
          <strong>CAVE (ohrožení života):</strong> {child.cave}
        </div>
      )}

      <div className="row">
        <span className="row-label">Plavec</span>
        <span className="row-value">
          {child.swimmer === null ? 'neuvedeno' : SWIMMER_LABELS[child.swimmer]}
          {child.bedwetting === true ? ' · Noční pomočování: Ano' : ''}
        </span>
      </div>

      {child.allergies.length > 0 ? (
        <div className="row">
          <span className="row-label">Alergie</span>
          <span className="row-value">
            {child.allergies.map((allergy) => `${ALLERGY_KIND_LABELS[allergy.kind]}: ${allergy.value}`).join(' | ')}
          </span>
        </div>
      ) : null}

      {child.dietRestrictions !== null ? (
        <div className="row">
          <span className="row-label">Dieta / jídlo</span>
          <span className="row-value">{child.dietRestrictions}</span>
        </div>
      ) : null}

      {child.medications.length > 0 ? (
        <div className="row">
          <span className="row-label">Léky</span>
          <span className="row-value">
            <ul>
              {child.medications.map((med, medIndex) => (
                <li key={`${med.name}-${medIndex}`}>
                  <strong>{med.name}</strong> - {med.dosage}
                  {med.purpose !== null && med.purpose !== '' ? ` (${med.purpose})` : ''} (
                  {formatMedicationAdminLabel(med.selfAdminister)})
                </li>
              ))}
            </ul>
          </span>
        </div>
      ) : null}

      {child.chronicConditions !== null ? (
        <div className="row">
          <span className="row-label">Chronické potíže</span>
          <span className="row-value">{child.chronicConditions}</span>
        </div>
      ) : null}

      {child.psychologicalNotes !== null ? (
        <div className="row">
          <span className="row-label">Psychika a chování</span>
          <span className="row-value">{child.psychologicalNotes}</span>
        </div>
      ) : null}

      {child.additionalInfo !== null ? (
        <div className="row">
          <span className="row-label">Další zdravotní info</span>
          <span className="row-value">{child.additionalInfo}</span>
        </div>
      ) : null}

      {child.registrationHealthNote !== null ? (
        <div className="row">
          <span className="row-label">Poznámka z přihlášky</span>
          <span className="row-value">{child.registrationHealthNote}</span>
        </div>
      ) : null}
    </article>
  );
}

function OddilHandoutSheet({
  letterhead,
  turnusName,
  turnusDatesLabel,
  generatedAtLabel,
  sheet,
  pageBreak,
}: {
  letterhead: Letterhead;
  turnusName: string;
  turnusDatesLabel: string;
  generatedAtLabel: string;
  sheet: OddilHealthHandoutSheet;
  pageBreak: boolean;
}) {
  return (
    <section className={pageBreak ? 'sheet page-break' : 'sheet'} data-oddil-health-sheet={sheet.id}>
      <table className="page-frame">
        <thead>
          <tr>
            <td>
              <div className="frame-header-spacer" />
            </td>
          </tr>
        </thead>
        <tfoot>
          <tr>
            <td>
              <div className="frame-footer-spacer" />
            </td>
          </tr>
        </tfoot>
        <tbody>
          <tr>
            <td>
              <PrintoutHeader
                letterhead={letterhead}
                title={`Zdravotní přehled pro vedoucí - ${sheet.name}`}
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
                <p
                  style={{ padding: '16pt 0', textAlign: 'center', color: PRINTOUT_COLORS.muted, fontStyle: 'italic' }}
                >
                  V tomto oddílu nejsou zařazeni žádní účastníci.
                </p>
              ) : (
                sheet.participants.map((child, index) => (
                  <HandoutChildCard key={child.id} child={child} index={index} />
                ))
              )}
            </td>
          </tr>
        </tbody>
      </table>
    </section>
  );
}

// Privacy-minimized Zdravotní přehled pro vedoucí oddílů (A4 portrait, 1 page-broken section per Oddíl).
// Deliberately omits rodné číslo, insurer, GP, addresses, Guardian contacts, and Oddíly module notes.
export function HealthSummaryOddilyDocument({
  letterhead,
  turnusName,
  turnusDatesLabel,
  generatedAtLabel,
  model,
}: HealthSummaryOddilyDocumentProps & { letterhead: Letterhead }) {
  return (
    <PortraitPrintoutLayout title={`Zdravotní přehled pro vedoucí oddílů - ${turnusName}`} extraStyles={STYLES}>
      <div className="confidential-fixed-header" data-confidential-stamp="header">
        {CONFIDENTIAL_HEALTH_STAMP}
      </div>
      <footer className="confidential-fixed-footer" data-confidential-stamp="footer">
        {CONFIDENTIAL_HEALTH_STAMP}
      </footer>

      {model.sheets.length === 0 ? (
        <section className="sheet">
          <table className="page-frame">
            <thead>
              <tr>
                <td>
                  <div className="frame-header-spacer" />
                </td>
              </tr>
            </thead>
            <tfoot>
              <tr>
                <td>
                  <div className="frame-footer-spacer" />
                </td>
              </tr>
            </tfoot>
            <tbody>
              <tr>
                <td>
                  <PrintoutHeader
                    letterhead={letterhead}
                    title="Zdravotní přehled pro vedoucí oddílů"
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
                    V tomto turnusu zatím nejsou vytvořené žádné oddíly ani zařazení účastníci.
                  </p>
                </td>
              </tr>
            </tbody>
          </table>
        </section>
      ) : (
        model.sheets.map((sheet, index) => (
          <OddilHandoutSheet
            key={sheet.id}
            letterhead={letterhead}
            turnusName={turnusName}
            turnusDatesLabel={turnusDatesLabel}
            generatedAtLabel={generatedAtLabel}
            sheet={sheet}
            pageBreak={index > 0}
          />
        ))
      )}
    </PortraitPrintoutLayout>
  );
}
