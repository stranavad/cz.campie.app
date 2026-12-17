import { DocumentLayout, Fact, type Letterhead } from '../../../core/documents/document-layout.tsx';

export interface AttendanceConfirmationProps {
  readonly campName: string;
  readonly turnusName: string;
  readonly turnusPlace: string;
  readonly attendanceDates: string;
  readonly fromDateLabel: string;
  readonly toDateLabel: string;
  readonly participantName: string;
  readonly birthDate: string | null;
  // Null omits the amount line completely (e.g. when 100% was invoiced to a company).
  readonly amountLabel: string | null;
  readonly note: string | null;
  readonly issuedAtLabel: string;
}

const MUTED = '#57534e';
const BORDER = '#d6d3d1';
const SOFT_BG = '#f5f5f4';

const STYLES = `
  .subtitle {
    color: ${MUTED};
    font-size: 9.5pt;
    margin-top: -8pt;
    margin-bottom: 14pt;
  }
  .intro {
    margin-bottom: 12pt;
  }
  .section-heading {
    font-size: 8.5pt;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: ${MUTED};
    margin: 14pt 0 4pt;
  }
  .statement {
    margin-top: 16pt;
    padding: 10pt 12pt;
    background-color: ${SOFT_BG};
    border: 0.5pt solid ${BORDER};
    border-radius: 4pt;
    break-inside: avoid;
  }
  .statement p + p {
    margin-top: 6pt;
  }
  .statement-note {
    font-size: 9pt;
    color: ${MUTED};
  }
  .custom-note {
    margin-top: 12pt;
    padding: 8pt 10pt;
    border: 0.5pt solid ${BORDER};
    border-radius: 4pt;
    white-space: pre-line;
    break-inside: avoid;
  }
  .custom-note-label {
    font-size: 8.5pt;
    font-weight: 700;
    color: ${MUTED};
    margin-bottom: 3pt;
  }
  .sign-row {
    display: flex;
    justify-content: space-between;
    align-items: flex-end;
    gap: 14mm;
    margin-top: 18pt;
    break-inside: avoid;
  }
  .issued {
    font-size: 9.5pt;
  }
  .signatory {
    width: 72mm;
    padding-top: 28mm;
    text-align: center;
  }
  .signatory-line {
    border-top: 0.5pt solid ${BORDER};
    padding-top: 4pt;
  }
  .signatory-name {
    font-weight: 700;
  }
  .signatory-role {
    font-size: 8.5pt;
    color: ${MUTED};
    line-height: 1.35;
  }
`;

// Admin-issued Potvrzení o účasti: reflects the admin's explicit attendance date range, optional amount
// (omitted when null) and optional note.
export function AttendanceConfirmationDocument({
  letterhead,
  campName,
  turnusName,
  turnusPlace,
  attendanceDates,
  fromDateLabel,
  toDateLabel,
  participantName,
  birthDate,
  amountLabel,
  note,
  issuedAtLabel,
}: AttendanceConfirmationProps & { letterhead: Letterhead }) {
  return (
    <DocumentLayout letterhead={letterhead} title="Potvrzení o účasti">
      <style dangerouslySetInnerHTML={{ __html: STYLES }} />

      <p className="subtitle">pro účely příspěvku zaměstnavatele, zdravotní pojišťovny nebo jiného poskytovatele</p>

      <p className="intro">
        Pořadatel <strong>{letterhead.legalName}</strong> (IČO {letterhead.ico}, sídlem {letterhead.address}) tímto
        potvrzuje níže uvedenou účast na zotavovací akci.
      </p>

      <div className="section-heading">Akce</div>
      <Fact label="Tábor">{campName}</Fact>
      <Fact label="Turnus">{turnusName}</Fact>
      <Fact label="Termín účasti">
        <strong data-field="attendance-dates">{attendanceDates}</strong>
      </Fact>
      {turnusPlace.trim() === '' ? null : <Fact label="Místo">{turnusPlace}</Fact>}
      <Fact label="Pořadatel">{letterhead.legalName}</Fact>

      <div className="section-heading">Účastník</div>
      <Fact label="Jméno a příjmení">
        <strong data-field="participant-name">{participantName}</strong>
      </Fact>
      {birthDate === null ? null : (
        <Fact label="Datum narození">
          <span data-field="participant-birth-date">{birthDate}</span>
        </Fact>
      )}

      {amountLabel === null ? null : (
        <>
          <div className="section-heading">Platba</div>
          <Fact label="Uhrazená částka">
            <strong data-field="attendance-amount">{amountLabel}</strong>
          </Fact>
        </>
      )}

      <div className="statement" style={{ borderLeft: `3pt solid ${letterhead.accentColour}` }}>
        {amountLabel === null ? (
          <p>
            Potvrzujeme, že výše uvedený účastník se zúčastnil akce v termínu od <strong>{fromDateLabel}</strong> do{' '}
            <strong>{toDateLabel}</strong>.
          </p>
        ) : (
          <p>
            Potvrzujeme, že výše uvedený účastník se zúčastnil akce v termínu od <strong>{fromDateLabel}</strong> do{' '}
            <strong>{toDateLabel}</strong> a za jeho účast byla uhrazena částka <strong>{amountLabel}</strong>.
          </p>
        )}
        <p className="statement-note">Potvrzení se vydává na žádost zákonného zástupce účastníka.</p>
      </div>

      {note === null || note.trim() === '' ? null : (
        <div className="custom-note" data-field="attendance-note">
          <div className="custom-note-label">Poznámka</div>
          <div>{note}</div>
        </div>
      )}

      <div className="sign-row">
        <div className="issued" data-field="issued-at">
          Vystaveno dne <strong>{issuedAtLabel}</strong>
        </div>
        <div className="signatory">
          <div className="signatory-line">
            <div className="signatory-name" data-field="statutory-representative">
              {letterhead.statutoryRepresentative}
            </div>
            <div className="signatory-role">
              {letterhead.legalName}
              <br />
              IČO {letterhead.ico}
            </div>
          </div>
        </div>
      </div>
    </DocumentLayout>
  );
}
