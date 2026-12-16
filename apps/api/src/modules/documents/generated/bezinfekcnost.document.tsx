import { DocumentLayout, Fact, type Letterhead } from '../../../core/documents/document-layout.tsx';

export interface BezinfekcnostProps {
  readonly campName: string;
  readonly turnusName: string;
  readonly turnusDates: string;
  readonly turnusPlace: string;
  readonly participantName: string;
  readonly birthDate: string | null;
  readonly participantAddress: string | null;
}

const MUTED = '#57534e';
const LINE = '#78716c';
const SOFT_BG = '#f5f5f4';

const STYLES = `
  .subtitle {
    color: ${MUTED};
    font-size: 9.5pt;
    margin-top: -8pt;
    margin-bottom: 14pt;
  }
  .section {
    margin-bottom: 14pt;
    break-inside: avoid;
  }
  .blank-line {
    display: inline-block;
    border-bottom: 0.6pt dotted ${LINE};
    min-height: 12pt;
    width: 100%;
    vertical-align: bottom;
  }
  .declaration p {
    margin-bottom: 9pt;
    text-align: justify;
  }
  .phones {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 14pt;
    margin: 8pt 0 12pt;
  }
  .phone-label {
    font-size: 8.5pt;
    color: ${MUTED};
    margin-bottom: 2pt;
  }
  .signing-box {
    margin-top: 22pt;
    break-inside: avoid;
  }
  .signing-row {
    display: flex;
    align-items: baseline;
    gap: 8pt;
    margin-bottom: 20pt;
  }
  .signing-fill {
    flex: 1;
    border-bottom: 0.6pt dotted ${LINE};
    min-height: 13pt;
  }
  .signature-line {
    width: 65%;
    margin-left: auto;
    text-align: center;
  }
  .signature-rule {
    border-bottom: 0.6pt dotted ${LINE};
    min-height: 22pt;
    margin-bottom: 3pt;
  }
  .signature-label {
    font-size: 8.5pt;
    color: ${MUTED};
  }
  .note-box {
    margin-top: 16pt;
    padding: 8pt 10pt;
    background-color: ${SOFT_BG};
    border-radius: 4pt;
    font-size: 9pt;
    color: ${MUTED};
  }
`;

// Pre-filled Prohlášení o bezinfekčnosti (§ 9 odst. 3 zákona č. 258/2000 Sb.), branded with the Organisation's
// legal identity and Camp branding. Signing place, signing date and signature line stay strictly blank because
// the declaration may be signed at most 1 day before departure. Rodné číslo is intentionally omitted.
export function BezinfekcnostDocument({
  letterhead,
  campName,
  turnusName,
  turnusDates,
  turnusPlace,
  participantName,
  birthDate,
  participantAddress,
}: BezinfekcnostProps & { letterhead: Letterhead }) {
  return (
    <DocumentLayout letterhead={letterhead} title="Prohlášení o bezinfekčnosti">
      <style dangerouslySetInnerHTML={{ __html: STYLES }} />

      <p className="subtitle">
        Písemné prohlášení podle § 9 odst. 3 zákona č. 258/2000 Sb., o ochraně veřejného zdraví
      </p>

      <section className="section">
        <Fact label="Tábor">{campName}</Fact>
        <Fact label="Turnus">{turnusName}</Fact>
        <Fact label="Termín">{turnusDates}</Fact>
        {turnusPlace.trim() === '' ? null : <Fact label="Místo">{turnusPlace}</Fact>}
      </section>

      <section className="section">
        <Fact label="Jméno a příjmení dítěte">
          <strong data-field="participant-name">{participantName}</strong>
        </Fact>
        <Fact label="Datum narození">
          {birthDate !== null ? (
            <span data-field="participant-birth-date">{birthDate}</span>
          ) : (
            <span className="blank-line" data-blank="participant-birth-date" />
          )}
        </Fact>
        <Fact label="Adresa trvalého pobytu">
          {participantAddress !== null ? (
            <span data-field="participant-address">{participantAddress}</span>
          ) : (
            <span className="blank-line" data-blank="participant-address" />
          )}
        </Fact>
      </section>

      <section className="section declaration">
        <p>
          Prohlašuji, že dítě <strong>nejeví známky akutního onemocnění</strong> (například horečky nebo průjmu) a že{' '}
          <strong>ve 14 kalendářních dnech před odjezdem</strong> nepřišlo do styku s fyzickou osobou nemocnou infekčním
          onemocněním nebo podezřelou z nákazy a není mu nařízeno karanténní opatření.
        </p>
        <p>
          Prohlašuji, že od vydání posudku o zdravotní způsobilosti nedošlo ke změně zdravotního stavu dítěte, která by
          jeho způsobilost k účasti omezovala.
        </p>
        <p>Po dobu tábora budu k zastižení na těchto telefonních číslech:</p>
        <div className="phones">
          <div>
            <div className="phone-label">Telefon</div>
            <div className="blank-line" data-blank="guardian-phone" />
          </div>
          <div>
            <div className="phone-label">Druhý telefon</div>
            <div className="blank-line" data-blank="second-guardian-phone" />
          </div>
        </div>
        <p>Jsem si vědom(a) právních následků, které by mě postihly, kdyby toto prohlášení nebylo pravdivé.</p>
      </section>

      <section className="signing-box">
        <div className="signing-row">
          <span>V</span>
          <span className="signing-fill" data-blank="signing-place" />
          <span>dne</span>
          <span className="signing-fill" data-blank="signing-date" />
        </div>
        <div className="signature-line">
          <div className="signature-rule" data-blank="signature" />
          <div className="signature-label">Podpis zákonného zástupce</div>
        </div>
      </section>

      <div className="note-box">
        Prohlášení nesmí být starší než jeden den. Podepište ho v den odjezdu nebo den předem a odevzdejte při nástupu
        dítěte.
      </div>
    </DocumentLayout>
  );
}
