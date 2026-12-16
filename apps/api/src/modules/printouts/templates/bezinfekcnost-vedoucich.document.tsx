import type { BezinfekcnostVedoucichModel } from '@repo/schema/printouts';
import { czechDate } from '@repo/schema/shared';

import type { Letterhead } from '../../../core/documents/document-layout.tsx';
import { PortraitPrintoutLayout, PRINTOUT_COLORS, PrintoutFooter, PrintoutHeader } from './printout-layout.tsx';

export interface BezinfekcnostVedoucichDocumentProps {
  readonly turnusName: string;
  readonly turnusDatesLabel: string;
  readonly model: BezinfekcnostVedoucichModel;
}

const STYLES = `
  .sheet {
    display: flex;
    flex-direction: column;
    min-height: calc(100vh - 2pt);
  }
  .legal-box {
    font-size: 9pt;
    line-height: 1.4;
    margin-bottom: 10pt;
  }
  .legal-box p {
    margin-bottom: 4pt;
  }
  .legal-note {
    font-size: 7.8pt;
    color: ${PRINTOUT_COLORS.muted};
  }
  table.leaders {
    width: 100%;
    border-collapse: collapse;
    table-layout: fixed;
  }
  table.leaders th {
    background-color: ${PRINTOUT_COLORS.softBg};
    color: ${PRINTOUT_COLORS.text};
    font-weight: 700;
    font-size: 8.2pt;
    text-align: left;
    padding: 4pt 5pt;
    border: 0.5pt solid ${PRINTOUT_COLORS.border};
  }
  table.leaders td {
    padding: 5.5pt 5pt;
    border: 0.5pt solid ${PRINTOUT_COLORS.border};
    font-size: 9.2pt;
    vertical-align: middle;
  }
  .center { text-align: center; }
`;

// Portrait A4 Bezinfekčnost vedoucích for Turnus-assigned Vedoucí, sorted Czech-locale by surname.
// Deliberately prints Datum narození (or blank writable cell when unset) and never rodné číslo.
// Legal wording reflects zákon č. 258/2000 Sb. (§ 10 odst. 1 až 3 a § 19 odst. 2, bez zrušeného
// zdravotního průkazu).
export function BezinfekcnostVedoucichDocument({
  letterhead,
  turnusName,
  turnusDatesLabel,
  model,
}: BezinfekcnostVedoucichDocumentProps & { letterhead: Letterhead }) {
  return (
    <PortraitPrintoutLayout title={`Bezinfekčnost vedoucích - ${turnusName}`} extraStyles={STYLES}>
      <div className="sheet">
        <PrintoutHeader
          letterhead={letterhead}
          title="Prohlášení o bezinfekčnosti - pracovníci tábora"
          meta={
            <>
              <div>
                <strong>{turnusName}</strong>
              </div>
              <div>{turnusDatesLabel}</div>
            </>
          }
        />

        <div className="legal-box">
          <p>
            Svým podpisem v tabulce níže prohlašuji jako fyzická osoba činná při této akci, že jsem k této činnosti
            zdravotně způsobilý/á, od vydání posudku o zdravotní způsobilosti nedošlo ke změně mé zdravotní
            způsobilosti, nejevím známky akutního onemocnění (například horečky, průjmu nebo vyrážky), není mi nařízeno
            karanténní opatření a ve 14 kalendářních dnech před zahájením akce jsem podle svého vědomí nepřišel/přišla
            do styku s fyzickou osobou nemocnou infekčním onemocněním nebo podezřelou z nákazy.
          </p>
          <p className="legal-note">
            Podpisový arch při nástupu na akci. Zdravotní způsobilost fyzických osob činných jako dozor nebo zdravotník
            upravuje § 10 odst. 1 a 2 zákona č. 258/2000 Sb., o ochraně veřejného zdraví (posudek platí do doby, dokud
            nedojde ke změně zdravotní způsobilosti); osoby činné při stravování splňují předpoklady pro výkon činností
            epidemiologicky závažných podle § 10 odst. 3 a § 19 odst. 2 téhož zákona. Jsem si vědom/a důsledků
            nepravdivého prohlášení. Doporučujeme podepsat v den nástupu na turnus.
          </p>
        </div>

        {model.leaders.length === 0 ? (
          <p style={{ padding: '24pt 0', textAlign: 'center', color: PRINTOUT_COLORS.muted, fontStyle: 'italic' }}>
            K tomuto turnusu nejsou přiřazeni žádní vedoucí.
          </p>
        ) : (
          <table className="leaders" data-bezinfekcnost-vedoucich="true">
            <colgroup>
              <col style={{ width: '5%' }} />
              <col style={{ width: '17%' }} />
              <col style={{ width: '19%' }} />
              <col style={{ width: '17%' }} />
              <col style={{ width: '13%' }} />
              <col style={{ width: '29%' }} />
            </colgroup>
            <thead>
              <tr>
                <th className="center">#</th>
                <th>Jméno</th>
                <th>Příjmení</th>
                <th>Datum narození</th>
                <th className="center">Datum</th>
                <th>Vlastnoruční podpis</th>
              </tr>
            </thead>
            <tbody>
              {model.leaders.map((leader, index) => (
                <tr key={leader.id} data-vedouci-row={leader.id}>
                  <td className="center tabular" style={{ color: PRINTOUT_COLORS.subtle }}>
                    {index + 1}
                  </td>
                  <td>{leader.firstName}</td>
                  <td style={{ fontWeight: 600 }}>{leader.lastName}</td>
                  <td className="tabular">{leader.birthDate === null ? '' : czechDate(leader.birthDate)}</td>
                  <td />
                  <td />
                </tr>
              ))}
            </tbody>
          </table>
        )}

        <div style={{ flex: 1 }} />
        <PrintoutFooter letterhead={letterhead} />
      </div>
    </PortraitPrintoutLayout>
  );
}
