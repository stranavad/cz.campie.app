import type { NesouhlasyOverviewModel, NesouhlasyPersonRow } from '@repo/schema/printouts';
import { czechDate, pragueDateOf } from '@repo/schema/shared';

import type { Letterhead } from '../../../core/documents/document-layout.tsx';
import { LandscapePrintoutLayout, PRINTOUT_COLORS, PrintoutFooter, PrintoutHeader } from './printout-layout.tsx';

export interface NesouhlasyDocumentProps {
  readonly turnusName: string;
  readonly generatedAtLabel: string;
  readonly showOddil: boolean;
  readonly model: NesouhlasyOverviewModel;
}

const STYLES = `
  .block {
    margin-bottom: 12pt;
  }
  .block-title {
    font-size: 10.5pt;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    margin-bottom: 6pt;
    padding: 3pt 6pt;
    border-radius: 2pt;
  }
  .block-withdrawn {
    background-color: ${PRINTOUT_COLORS.dangerBg};
    color: ${PRINTOUT_COLORS.dangerText};
    border-left: 3pt solid ${PRINTOUT_COLORS.dangerBorder};
  }
  .block-unsigned {
    background-color: ${PRINTOUT_COLORS.warningBg};
    color: ${PRINTOUT_COLORS.warningText};
    border-left: 3pt solid ${PRINTOUT_COLORS.warningBorder};
  }
  .block-declined {
    background-color: ${PRINTOUT_COLORS.softBg};
    color: ${PRINTOUT_COLORS.text};
    border-left: 3pt solid ${PRINTOUT_COLORS.borderStrong};
  }
  .cards {
    display: flex;
    flex-wrap: wrap;
    gap: 8pt;
    align-items: flex-start;
  }
  .card {
    flex: 1 1 215pt;
    max-width: 310pt;
    min-width: 0;
    border: 0.6pt solid ${PRINTOUT_COLORS.border};
    border-radius: 2.5pt;
    padding: 5pt 7pt;
  }
  .card-danger {
    border-color: ${PRINTOUT_COLORS.dangerBorder};
  }
  .card-warning {
    border-color: ${PRINTOUT_COLORS.warningBorder};
  }
  .card-header {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 6pt;
    padding-bottom: 3pt;
    margin-bottom: 4pt;
    border-bottom: 0.8pt solid ${PRINTOUT_COLORS.border};
  }
  .card-title {
    font-size: 9.5pt;
    font-weight: 700;
  }
  .card-count {
    font-size: 8.5pt;
    font-weight: 700;
    color: ${PRINTOUT_COLORS.muted};
    white-space: nowrap;
  }
  .person-row {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 6pt;
    padding: 1.5pt 0;
    border-bottom: 0.5pt dotted ${PRINTOUT_COLORS.border};
    font-size: 9pt;
  }
  .person-row:last-child {
    border-bottom: none;
  }
  .oddil-tag {
    white-space: nowrap;
    font-size: 8pt;
    color: ${PRINTOUT_COLORS.muted};
  }
  .consent-subheading {
    font-size: 9.5pt;
    font-weight: 700;
    margin: 6pt 0 4pt;
    color: ${PRINTOUT_COLORS.muted};
  }
`;

function PersonList({
  rows,
  showOddil,
}: {
  rows: readonly (NesouhlasyPersonRow & { readonly extra?: string | null })[];
  showOddil: boolean;
}) {
  return (
    <ol>
      {rows.map((person) => (
        <li key={person.participantId} className="person-row">
          <span>
            <strong>{person.lastName}</strong> {person.firstName}
            {person.extra !== undefined && person.extra !== null ? (
              <span style={{ color: PRINTOUT_COLORS.muted, fontSize: '8pt' }}> ({person.extra})</span>
            ) : null}
          </span>
          {showOddil ? <span className="oddil-tag">{person.oddilName ?? 'Nezařazeno'}</span> : null}
        </li>
      ))}
    </ol>
  );
}

// Operational Declined items overview (Přehled nesouhlasů): landscape A4 with three blocks:
// (1) Odvolané souhlasy (Withdrawn), (2) Nepodepsané souhlasy (unsigned), (3) declined yes_no items grouped
// by Consent (most declined first), showing each child's Oddíl when the oddily module is enabled.
export function NesouhlasyDocument({
  letterhead,
  turnusName,
  generatedAtLabel,
  showOddil,
  model,
}: NesouhlasyDocumentProps & { letterhead: Letterhead }) {
  return (
    <LandscapePrintoutLayout title={`Přehled nesouhlasů - ${turnusName}`} extraStyles={STYLES}>
      <PrintoutHeader
        letterhead={letterhead}
        title="Přehled nesouhlasů"
        meta={
          <>
            <div>
              <strong>{turnusName}</strong>
            </div>
            <div>Vygenerováno {generatedAtLabel}</div>
          </>
        }
      />

      {model.isEmpty ? (
        <p style={{ padding: '20pt 0', fontSize: '10.5pt', color: PRINTOUT_COLORS.muted }}>
          Žádné nesouhlasy - všichni účastníci mají podepsané všechny souhlasy bez odmítnutých položek.
        </p>
      ) : (
        <>
          {model.withdrawn.length > 0 ? (
            <section className="block" data-block="withdrawn">
              <h2 className="block-title block-withdrawn">Odvolané souhlasy</h2>
              <div className="cards">
                {model.withdrawn.map((group) => (
                  <div key={group.consentId} className="card card-danger avoid-break">
                    <div className="card-header" style={{ borderBottomColor: PRINTOUT_COLORS.dangerBorder }}>
                      <span className="card-title">{group.consentTitle}</span>
                      <span className="card-count">{group.entries.length}</span>
                    </div>
                    <PersonList
                      rows={group.entries.map((entry) => ({
                        ...entry,
                        extra:
                          entry.withdrawnAt === null
                            ? null
                            : `odvoláno ${czechDate(pragueDateOf(new Date(entry.withdrawnAt)))}`,
                      }))}
                      showOddil={showOddil}
                    />
                  </div>
                ))}
              </div>
            </section>
          ) : null}

          {model.unsigned.length > 0 ? (
            <section className="block" data-block="unsigned">
              <h2 className="block-title block-unsigned">Nepodepsané souhlasy</h2>
              <div className="cards">
                {model.unsigned.map((group) => (
                  <div key={group.consentId} className="card card-warning avoid-break">
                    <div className="card-header" style={{ borderBottomColor: PRINTOUT_COLORS.warningBorder }}>
                      <span className="card-title">{group.consentTitle}</span>
                      <span className="card-count">{group.entries.length}</span>
                    </div>
                    <PersonList rows={group.entries} showOddil={showOddil} />
                  </div>
                ))}
              </div>
            </section>
          ) : null}

          {model.declinedByConsent.length > 0 ? (
            <section className="block" data-block="declined">
              <h2 className="block-title block-declined">Odmítnuté položky souhlasů</h2>
              {model.declinedByConsent.map((consent) => (
                <div key={consent.consentId} style={{ marginBottom: '8pt' }}>
                  <h3 className="consent-subheading">{consent.consentTitle}</h3>
                  <div className="cards">
                    {consent.items.map((item) => (
                      <div
                        key={item.itemId}
                        className={item.isPhoto ? 'card card-danger avoid-break' : 'card avoid-break'}
                        data-declined-item={item.itemId}
                      >
                        <div
                          className="card-header"
                          style={{
                            borderBottomColor: item.isPhoto ? PRINTOUT_COLORS.dangerBorder : letterhead.accentColour,
                          }}
                        >
                          <span className="card-title">{item.title}</span>
                          <span className="card-count">{item.decliners.length}</span>
                        </div>
                        <PersonList rows={item.decliners} showOddil={showOddil} />
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </section>
          ) : null}
        </>
      )}

      <PrintoutFooter letterhead={letterhead} />
    </LandscapePrintoutLayout>
  );
}
