import { DocumentLayout, Fact, type Letterhead } from '../../../core/documents/document-layout.tsx';

export interface RegistrationConfirmationProps {
  readonly campName: string;
  readonly turnusName: string;
  readonly turnusDates: string;
  readonly turnusPlace: string;
  readonly participantName: string;
  readonly birthDate: string | null;
  readonly variableSymbol: string;
  readonly guardianShareLabel: string;
  readonly companyInvoice: {
    readonly companyName: string;
    readonly ico: string;
    readonly amountLabel: string;
  } | null;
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
  .sign-row {
    display: flex;
    justify-content: space-between;
    align-items: flex-end;
    gap: 14mm;
    margin-top: 26pt;
    break-inside: avoid;
  }
  .issued {
    font-size: 9.5pt;
  }
  .signatory {
    width: 72mm;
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

// Self-service Potvrzení o přihlášení a platbě: honest registration + payment wording regardless of date
// (never claiming attendance), printing only the guardian's own paid share per Participant.
export function RegistrationConfirmationDocument({
  letterhead,
  campName,
  turnusName,
  turnusDates,
  turnusPlace,
  participantName,
  birthDate,
  variableSymbol,
  guardianShareLabel,
  companyInvoice,
  issuedAtLabel,
}: RegistrationConfirmationProps & { letterhead: Letterhead }) {
  return (
    <DocumentLayout letterhead={letterhead} title="Potvrzení o přihlášení a platbě">
      <style dangerouslySetInnerHTML={{ __html: STYLES }} />

      <p className="subtitle">pro účely příspěvku zaměstnavatele, zdravotní pojišťovny nebo jiného poskytovatele</p>

      <p className="intro">
        Pořadatel <strong>{letterhead.legalName}</strong> (IČO {letterhead.ico}, sídlem {letterhead.address}) tímto
        potvrzuje níže uvedené údaje o přihlášení a úhradě.
      </p>

      <div className="section-heading">Akce</div>
      <Fact label="Tábor">{campName}</Fact>
      <Fact label="Turnus">{turnusName}</Fact>
      <Fact label="Termín">{turnusDates}</Fact>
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

      <div className="section-heading">Úhrada zákonného zástupce</div>
      <Fact label="Variabilní symbol">{variableSymbol}</Fact>
      <Fact label="Uhrazený podíl zákonného zástupce">
        <strong data-field="guardian-share">{guardianShareLabel}</strong>
      </Fact>
      {companyInvoice === null ? null : (
        <Fact label="Část fakturovaná firmě">
          <span data-field="company-invoice">
            {companyInvoice.companyName} (IČO {companyInvoice.ico}) - {companyInvoice.amountLabel}
          </span>
        </Fact>
      )}

      <div className="statement" style={{ borderLeft: `3pt solid ${letterhead.accentColour}` }}>
        <p>
          Potvrzujeme, že výše uvedený účastník je přihlášen na termín <strong>{turnusDates}</strong> a že uvedený podíl
          zákonného zástupce ve výši <strong>{guardianShareLabel}</strong> byl uhrazen v plné výši.
        </p>
        {companyInvoice === null ? null : (
          <p className="statement-note">
            Část celkové ceny přihlášky ({companyInvoice.amountLabel}) je fakturována společnosti{' '}
            {companyInvoice.companyName} (IČO {companyInvoice.ico}). Výše uvedená částka představuje pouze podíl
            uhrazený zákonným zástupcem.
          </p>
        )}
        <p className="statement-note">
          Toto potvrzení dokládá přihlášení a úhradu podílu zákonného zástupce. Potvrzení o skutečné účasti na akci
          vystavuje pořadatel samostatně.
        </p>
      </div>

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
