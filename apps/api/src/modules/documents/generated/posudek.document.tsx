import type { ReactNode } from 'react';

import type { Letterhead } from '../../../core/documents/document-layout.tsx';

export interface PosudekProps {
  readonly participantName: string;
  readonly birthDate: string | null;
  readonly participantAddress: string | null;
  readonly guardianName: string | null;
}

const TEXT = '#1c1917';
const MUTED = '#57534e';
const BORDER = '#44403c';
const SOFT_BG = '#f5f5f4';
const LINE = '#78716c';

const STYLES = `
  @page { size: A4; margin: 11mm 14mm 12mm; }
  * { box-sizing: border-box; }
  html, body {
    margin: 0;
    padding: 0;
    color: ${TEXT};
    font-family: 'Noto Sans', 'Liberation Sans', Arial, sans-serif;
    font-size: 8.5pt;
    line-height: 1.32;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  h1, h2, p { margin: 0; }
  .title {
    font-size: 11pt;
    font-weight: 700;
    text-align: center;
    line-height: 1.25;
    margin-bottom: 6pt;
  }
  .evidence-row {
    display: flex;
    align-items: baseline;
    gap: 6pt;
    margin-bottom: 6pt;
  }
  .evidence-label {
    font-weight: 700;
    white-space: nowrap;
  }
  .box {
    border: 0.75pt solid ${BORDER};
    margin-bottom: 5.5pt;
    break-inside: avoid;
  }
  .box-title {
    background-color: ${SOFT_BG};
    border-bottom: 0.5pt solid ${BORDER};
    padding: 3pt 6pt;
    font-weight: 700;
    font-size: 8.75pt;
  }
  .box-body {
    padding: 4.5pt 6pt;
  }
  .field-row {
    display: flex;
    align-items: baseline;
    gap: 6pt;
    margin-bottom: 3.5pt;
  }
  .field-row:last-child {
    margin-bottom: 0;
  }
  .field-label {
    color: ${TEXT};
    flex-shrink: 0;
  }
  .field-stacked {
    margin-bottom: 4pt;
  }
  .field-stacked:last-child {
    margin-bottom: 0;
  }
  .field-stacked-label {
    font-size: 7.75pt;
    color: ${MUTED};
    margin-bottom: 1.5pt;
  }
  .field-value {
    font-weight: 600;
    border-bottom: 0.5pt solid ${LINE};
    padding-bottom: 1pt;
    flex: 1;
    min-width: 0;
  }
  .blank-line {
    display: block;
    border-bottom: 0.5pt dotted ${LINE};
    min-height: 11.5pt;
    flex: 1;
    width: 100%;
  }
  .grid-2 {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8pt;
  }
  .subheading {
    font-weight: 700;
    margin: 2pt 0 2.5pt;
  }
  .options {
    margin: 0 0 3pt 10pt;
    padding: 0;
    list-style: none;
  }
  .options li {
    margin-bottom: 1.5pt;
  }
  .note {
    font-size: 7.5pt;
    color: ${MUTED};
    line-height: 1.28;
    margin-top: 3.5pt;
  }
  .pouceni {
    font-size: 7.6pt;
    line-height: 1.3;
    text-align: justify;
  }
  .doctor-block {
    margin-top: 8pt;
    display: grid;
    grid-template-columns: 38% 1fr;
    gap: 12pt;
    align-items: end;
    break-inside: avoid;
  }
  .sig-label {
    font-size: 7.5pt;
    color: ${MUTED};
    margin-top: 2.5pt;
  }
  .stamp-box {
    border-bottom: 0.5pt dotted ${LINE};
    min-height: 28pt;
  }
`;

function Box({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="box">
      <h2 className="box-title">{title}</h2>
      <div className="box-body">{children}</div>
    </section>
  );
}

function WritableField({
  label,
  value,
  inline = false,
  dataField,
}: {
  label: string;
  value?: string | null;
  inline?: boolean;
  dataField?: string;
}) {
  const filled = value !== undefined && value !== null && value.trim() !== '';

  if (inline) {
    return (
      <div className="field-row">
        <span className="field-label">{label}:</span>
        {filled ? (
          <span className="field-value" data-field={dataField}>
            {value}
          </span>
        ) : (
          <span className="blank-line" data-blank={dataField} />
        )}
      </div>
    );
  }

  return (
    <div className="field-stacked">
      <div className="field-stacked-label">{label}</div>
      {filled ? (
        <div className="field-value" data-field={dataField}>
          {value}
        </div>
      ) : (
        <div className="blank-line" data-blank={dataField} />
      )}
    </div>
  );
}

// Statutory Posudek o zdravotní způsobilosti dítěte (vyhláška č. 106/2001 Sb. ve znění vyhlášky č. 400/2025 Sb.).
// Deliberately skips DocumentLayout (carrying NO Camp letterhead or logo) and fills section 2 generically so the
// doctor-issued certificate stays valid across organisers for 2 years.
export function PosudekDocument({
  participantName,
  birthDate,
  participantAddress,
  guardianName,
}: PosudekProps & { letterhead: Letterhead }) {
  return (
    <html lang="cs">
      <head>
        <meta charSet="utf-8" />
        <title>Posudek o zdravotní způsobilosti dítěte</title>
        <style dangerouslySetInnerHTML={{ __html: STYLES }} />
      </head>
      <body>
        <main>
          <h1 className="title">
            POSUDEK O ZDRAVOTNÍ ZPŮSOBILOSTI DÍTĚTE K ÚČASTI NA ZOTAVOVACÍ AKCI A ŠKOLE V PŘÍRODĚ
          </h1>

          <div className="evidence-row">
            <span className="evidence-label">Evidenční číslo posudku:</span>
            <span className="blank-line" style={{ maxWidth: '55mm' }} data-blank="evidence-number" />
          </div>

          <Box title="1. Identifikační údaje">
            <WritableField label="Název poskytovatele zdravotních služeb vydávajícího posudek" inline />
            <div className="grid-2" style={{ marginBottom: '3.5pt' }}>
              <WritableField label="Adresa sídla nebo místa podnikání poskytovatele" />
              <WritableField label="IČO" />
            </div>
            <div className="grid-2" style={{ marginBottom: '3.5pt' }}>
              <WritableField
                label="Jméno, popřípadě jména, a příjmení posuzovaného dítěte"
                value={participantName}
                dataField="participant-name"
              />
              <WritableField
                label="Datum narození posuzovaného dítěte"
                value={birthDate}
                dataField="participant-birth-date"
              />
            </div>
            <WritableField
              label="Adresa místa trvalého pobytu nebo jiného bydliště na území České republiky posuzovaného dítěte"
              value={participantAddress}
              dataField="participant-address"
            />
          </Box>

          <Box title="2. Účel vydání posudku">
            <div className="field-value" data-field="purpose">
              Účast na zotavovací akci a škole v přírodě
            </div>
          </Box>

          <Box title="3. Posudkový závěr">
            <p className="subheading">A) Posuzované dítě k účasti na škole v přírodě nebo zotavovací akci</p>
            <ul className="options">
              <li>a) je zdravotně způsobilé*)</li>
              <li>b) není zdravotně způsobilé*)</li>
              <li>c) je zdravotně způsobilé s omezením*) **)</li>
            </ul>
            <div className="blank-line" style={{ marginBottom: '4pt' }} />

            <p className="subheading">B) Posuzované dítě</p>
            <WritableField label="a) se podrobilo stanoveným pravidelným očkováním: ANO - NE" inline />
            <WritableField label="b) je proti nákaze imunní (typ/druh)" inline />
            <WritableField label="c) má kontraindikaci proti očkování (typ/druh)" inline />
            <WritableField label="d) je alergické na" inline />
            <WritableField label="e) dlouhodobě užívá léky (typ/druh, dávka)" inline />

            <div className="note">
              <div>Poznámka:</div>
              <div>*) Nehodící se škrtněte.</div>
              <div>
                **) Bylo-li zjištěno, že posuzované dítě je zdravotně způsobilé s omezením, uvede se omezení podmiňující
                zdravotní způsobilost k účasti na zotavovací akci a škole v přírodě.
              </div>
            </div>
          </Box>

          <Box title="4. Poučení">
            <p className="pouceni">
              Proti bodu 3. části A) tohoto posudku lze podle § 46 odst. 1 zákona č. 373/2011 Sb., o specifických
              zdravotních službách, ve znění pozdějších předpisů, podat návrh na jeho přezkoumání do 10 pracovních dnů
              ode dne jeho prokazatelného předání poskytovatelem zdravotních služeb, který posudek vydal. Práva na
              přezkoumání lékařského posudku se lze vzdát. Podle § 46 odst. 3 téhož zákona nemá návrh na přezkoumání
              lékařského posudku odkladný účinek, jestliže z jeho závěru vyplývá, že posuzovaná osoba je pro účel, pro
              nějž byla posuzována, zdravotně nezpůsobilá nebo zdravotně způsobilá s podmínkou.
            </p>
          </Box>

          <Box title="5. Oprávněná osoba">
            <WritableField
              label="Jméno, popřípadě jména, a příjmení oprávněné osoby"
              value={guardianName}
              inline
              dataField="guardian-name"
            />
            <WritableField
              label="Vztah k posuzovanému dítěti (zákonný zástupce, opatrovník, pěstoun popř. další příbuzný dítěte)"
              inline
              dataField="guardian-relation"
            />
            <div className="grid-2" style={{ marginTop: '5pt' }}>
              <WritableField
                label="Oprávněná osoba převzala posudek do vlastních rukou dne"
                dataField="received-date"
              />
              <WritableField label="Podpis oprávněné osoby" dataField="guardian-signature" />
            </div>
          </Box>

          <div className="doctor-block">
            <div>
              <div className="blank-line" data-blank="issued-date" />
              <div className="sig-label">Datum vydání posudku</div>
            </div>
            <div>
              <div className="stamp-box" data-blank="doctor-signature" />
              <div className="sig-label">Jméno, příjmení a podpis lékaře, razítko poskytovatele zdravotních služeb</div>
            </div>
          </div>
        </main>
      </body>
    </html>
  );
}
