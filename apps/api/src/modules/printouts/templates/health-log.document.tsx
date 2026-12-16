import type { HealthLogPrintoutEntry, HealthLogPrintoutModel } from '@repo/schema/printouts';
import { czechDateTime } from '@repo/schema/shared';

import type { Letterhead } from '../../../core/documents/document-layout.tsx';
import { TICK_REMOVAL_LABELS, TICK_SIDE_LABELS } from './clinical-labels.ts';
import { PortraitPrintoutLayout, PRINTOUT_COLORS, PrintoutFooter, PrintoutHeader } from './printout-layout.tsx';

export interface HealthLogDocumentProps {
  readonly turnusName: string;
  readonly turnusDatesLabel: string;
  readonly generatedAtLabel: string;
  readonly model: HealthLogPrintoutModel;
}

const STYLES = `
  .summary-strip {
    display: flex;
    flex-wrap: wrap;
    gap: 12pt;
    padding: 5pt 8pt;
    margin-bottom: 8pt;
    border-radius: 3pt;
    background-color: ${PRINTOUT_COLORS.softBg};
    border: 0.5pt solid ${PRINTOUT_COLORS.border};
    font-size: 8.2pt;
    color: ${PRINTOUT_COLORS.muted};
  }
  .section-heading {
    font-size: 11pt;
    font-weight: 700;
    margin: 10pt 0 5pt;
    padding-bottom: 3pt;
    border-bottom: 1pt solid ${PRINTOUT_COLORS.borderStrong};
    break-after: avoid;
  }
  table.log-table {
    width: 100%;
    border-collapse: collapse;
    table-layout: fixed;
    margin-bottom: 8pt;
  }
  table.log-table th {
    background-color: ${PRINTOUT_COLORS.softBg};
    border: 0.5pt solid ${PRINTOUT_COLORS.border};
    padding: 3.5pt 4pt;
    font-size: 7.5pt;
    text-align: left;
  }
  table.log-table td {
    border: 0.5pt solid ${PRINTOUT_COLORS.border};
    padding: 4pt 4pt;
    font-size: 8pt;
    vertical-align: top;
    overflow-wrap: anywhere;
  }
  .tag {
    display: inline-block;
    padding: 0.5pt 3.5pt;
    border-radius: 2pt;
    font-size: 6.8pt;
    font-weight: 700;
    margin-right: 3pt;
    margin-bottom: 2pt;
  }
  .tag-incident {
    background-color: ${PRINTOUT_COLORS.softBg};
    border: 0.5pt solid ${PRINTOUT_COLORS.borderStrong};
    color: ${PRINTOUT_COLORS.text};
  }
  .tag-tick {
    background-color: ${PRINTOUT_COLORS.warningBg};
    border: 0.5pt solid ${PRINTOUT_COLORS.warningBorder};
    color: ${PRINTOUT_COLORS.warningText};
  }
  .tag-revision {
    background-color: ${PRINTOUT_COLORS.softBg};
    border: 0.5pt solid ${PRINTOUT_COLORS.border};
    color: ${PRINTOUT_COLORS.muted};
  }
  .tag-cancelled {
    background-color: ${PRINTOUT_COLORS.dangerBg};
    border: 0.5pt solid ${PRINTOUT_COLORS.dangerBorder};
    color: ${PRINTOUT_COLORS.dangerText};
  }
  .muted-note {
    font-size: 7.4pt;
    color: ${PRINTOUT_COLORS.muted};
    margin-top: 2pt;
    white-space: pre-wrap;
  }
  .clinical-text {
    white-space: pre-wrap;
  }
`;

function LogRow({ entry, cancelled }: { entry: HealthLogPrintoutEntry; cancelled: boolean }) {
  const timestamp = entry.kind === 'incident' ? entry.occurredAt : entry.foundAt;

  return (
    <tr data-log-entry={entry.id} data-log-kind={entry.kind} data-log-cancelled={cancelled ? 'true' : 'false'}>
      <td className="tabular">{czechDateTime(new Date(timestamp))}</td>
      <td>
        <strong>{entry.participantLastName}</strong> {entry.participantFirstName}
        {entry.oddilName === null ? null : (
          <div style={{ fontSize: '7.2pt', color: PRINTOUT_COLORS.muted }}>{entry.oddilName}</div>
        )}
      </td>
      <td>
        {entry.kind === 'incident' ? (
          <>
            <div>
              <span className="tag tag-incident">Událost</span>
              {entry.revisionCount > 1 ? (
                <span className="tag tag-revision" data-revision-count={entry.revisionCount}>
                  revize č. {entry.revisionCount}
                </span>
              ) : null}
              {entry.visibleToGuardians ? <span className="tag tag-revision">Sdíleno s rodiči</span> : null}
              {cancelled ? <span className="tag tag-cancelled">Stornováno</span> : null}
            </div>
            <div className="clinical-text">{entry.description}</div>
          </>
        ) : (
          <>
            <div>
              <span className="tag tag-tick">Klíště #{entry.sequenceNumber}</span>
              {cancelled ? <span className="tag tag-cancelled">Stornováno</span> : null}
            </div>
            <div>
              {TICK_SIDE_LABELS[entry.side]} · <strong>{TICK_REMOVAL_LABELS[entry.removalStatus]}</strong>
            </div>
            {entry.note === null || entry.note === '' ? null : <div className="muted-note">Poznámka: {entry.note}</div>}
          </>
        )}
        {cancelled ? (
          <div className="muted-note">
            <strong>
              Storno{entry.cancelledAt === null ? '' : ` (${czechDateTime(new Date(entry.cancelledAt))})`}:
            </strong>{' '}
            {entry.cancelReason ?? '-'}
          </div>
        ) : null}
      </td>
      <td>
        {entry.kind === 'incident' ? (
          <>
            <div className="clinical-text">{entry.procedure}</div>
            <div className="muted-note">Podpis: {entry.signature}</div>
          </>
        ) : (
          <span style={{ color: PRINTOUT_COLORS.muted }}>{TICK_REMOVAL_LABELS[entry.removalStatus]}</span>
        )}
      </td>
    </tr>
  );
}

// Chronological Zdravotnický deník turnusu (A4 portrait) for KHS inspections, hospital transfers and
// pre-cleanup archiving: renders decrypted active Health incidents (latest wording + revision indicator)
// and Ticks, plus an optional Storno appendix for soft-cancelled records.
export function HealthLogDocument({
  letterhead,
  turnusName,
  turnusDatesLabel,
  generatedAtLabel,
  model,
}: HealthLogDocumentProps & { letterhead: Letterhead }) {
  return (
    <PortraitPrintoutLayout title={`Zdravotnický deník turnusu - ${turnusName}`} extraStyles={STYLES}>
      <PrintoutHeader
        letterhead={letterhead}
        title="Zdravotnický deník turnusu"
        meta={
          <>
            <div>
              <strong>{turnusName}</strong> ({turnusDatesLabel})
            </div>
            <div>Vygenerováno {generatedAtLabel}</div>
          </>
        }
      />

      <div className="summary-strip tabular">
        <span>
          <strong>Události:</strong> {model.summary.activeIncidents}
        </span>
        <span>
          <strong>Klíšťata:</strong> {model.summary.activeTicks}
        </span>
        {model.includeCancelled ? (
          <span>
            <strong>Stornované záznamy v příloze:</strong>{' '}
            {model.summary.cancelledIncidents + model.summary.cancelledTicks}
          </span>
        ) : null}
      </div>

      {model.activeEntries.length === 0 ? (
        <p style={{ padding: '18pt 0', color: PRINTOUT_COLORS.muted, fontStyle: 'italic' }}>
          V tomto turnusu nejsou v deníku evidovány žádné aktivní zdravotní události ani klíšťata.
        </p>
      ) : (
        <table className="log-table" data-log-section="active">
          <thead>
            <tr>
              <th style={{ width: '16%' }}>Datum a čas</th>
              <th style={{ width: '19%' }}>Účastník</th>
              <th style={{ width: '37%' }}>Záznam / nález</th>
              <th style={{ width: '28%' }}>Postup a podpis</th>
            </tr>
          </thead>
          <tbody>
            {model.activeEntries.map((entry) => (
              <LogRow key={`${entry.kind}-${entry.id}`} entry={entry} cancelled={false} />
            ))}
          </tbody>
        </table>
      )}

      {model.includeCancelled && model.cancelledEntries.length > 0 ? (
        <section className="page-break" data-log-section="storno-appendix">
          <h2 className="section-heading">Příloha: Stornované záznamy</h2>
          <p style={{ fontSize: '8pt', color: PRINTOUT_COLORS.muted, marginBottom: '6pt' }}>
            Stornované záznamy zůstávají součástí nezměnitelného archivu deníku včetně uvedeného důvodu storna.
          </p>
          <table className="log-table">
            <thead>
              <tr>
                <th style={{ width: '16%' }}>Datum a čas</th>
                <th style={{ width: '19%' }}>Účastník</th>
                <th style={{ width: '37%' }}>Stornovaný záznam a důvod</th>
                <th style={{ width: '28%' }}>Postup a podpis</th>
              </tr>
            </thead>
            <tbody>
              {model.cancelledEntries.map((entry) => (
                <LogRow key={`cancelled-${entry.kind}-${entry.id}`} entry={entry} cancelled />
              ))}
            </tbody>
          </table>
        </section>
      ) : null}

      <PrintoutFooter letterhead={letterhead} />
    </PortraitPrintoutLayout>
  );
}
