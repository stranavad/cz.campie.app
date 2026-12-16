import { TICK_BODY_OUTLINE_PATH, TICK_BODY_VIEWBOX, tickPctToSvgCoords } from '@repo/schema/health';
import type { TickDepartureSlipModel, TickDepartureSlipTick } from '@repo/schema/printouts';
import { czechDate, czechDateTime } from '@repo/schema/shared';

import type { Letterhead } from '../../../core/documents/document-layout.tsx';
import { TICK_REMOVAL_LABELS, TICK_SIDE_LABELS } from './clinical-labels.ts';
import { PortraitPrintoutLayout, PRINTOUT_COLORS, PrintoutFooter, PrintoutHeader } from './printout-layout.tsx';

export interface TickDepartureSlipDocumentProps {
  readonly turnusName: string;
  readonly turnusDatesLabel: string;
  readonly generatedAtLabel: string;
  readonly model: TickDepartureSlipModel;
}

const STYLES = `
  .slip {
    display: flex;
    flex-direction: column;
    min-height: calc(100vh - 2pt);
  }
  .child-box {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 10pt;
    padding: 7pt 9pt;
    margin-bottom: 10pt;
    border-radius: 4pt;
    background-color: ${PRINTOUT_COLORS.softBg};
    border: 0.75pt solid ${PRINTOUT_COLORS.border};
  }
  .child-name {
    font-size: 13pt;
    font-weight: 700;
  }
  .child-meta {
    font-size: 8.8pt;
    color: ${PRINTOUT_COLORS.muted};
  }
  .diagrams {
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    gap: 12pt;
    margin-bottom: 12pt;
  }
  .diagram-panel {
    border: 0.75pt solid ${PRINTOUT_COLORS.border};
    border-radius: 4pt;
    padding: 8pt;
    text-align: center;
    background-color: ${PRINTOUT_COLORS.paper};
  }
  .diagram-label {
    font-size: 8.5pt;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: ${PRINTOUT_COLORS.muted};
    margin-bottom: 6pt;
  }
  table.ticks {
    width: 100%;
    border-collapse: collapse;
    table-layout: fixed;
    margin-bottom: 12pt;
  }
  table.ticks th {
    background-color: ${PRINTOUT_COLORS.softBg};
    border: 0.5pt solid ${PRINTOUT_COLORS.border};
    padding: 4pt 5pt;
    font-size: 8pt;
    text-align: left;
  }
  table.ticks td {
    border: 0.5pt solid ${PRINTOUT_COLORS.border};
    padding: 4.5pt 5pt;
    font-size: 8.5pt;
    vertical-align: top;
    overflow-wrap: anywhere;
  }
  .reminder-box {
    padding: 8pt 10pt;
    border-radius: 4pt;
    background-color: ${PRINTOUT_COLORS.warningBg};
    border: 0.75pt solid ${PRINTOUT_COLORS.warningBorder};
    color: ${PRINTOUT_COLORS.text};
    font-size: 8.8pt;
    line-height: 1.45;
  }
  .reminder-title {
    font-weight: 700;
    color: ${PRINTOUT_COLORS.warningText};
    margin-bottom: 3pt;
  }
`;

function BodyDiagramSvg({ side, ticks }: { side: 'front' | 'back'; ticks: readonly TickDepartureSlipTick[] }) {
  return (
    <div className="diagram-panel" data-tick-diagram={side}>
      <div className="diagram-label">{TICK_SIDE_LABELS[side]}</div>
      <svg
        viewBox={TICK_BODY_VIEWBOX}
        width="160"
        height="320"
        style={{ display: 'block', margin: '0 auto' }}
        role="img"
        aria-label={TICK_SIDE_LABELS[side]}
      >
        <ellipse
          cx="100"
          cy="40"
          rx="20"
          ry="24"
          fill={PRINTOUT_COLORS.softBg}
          stroke={PRINTOUT_COLORS.silhouetteStroke}
          strokeWidth="2"
        />
        <path
          d="M 90 61 L 90 76 L 110 76 L 110 61"
          fill={PRINTOUT_COLORS.softBg}
          stroke={PRINTOUT_COLORS.silhouetteStroke}
          strokeWidth="2"
        />
        <path
          d={TICK_BODY_OUTLINE_PATH}
          fill={PRINTOUT_COLORS.softBg}
          stroke={PRINTOUT_COLORS.silhouetteStroke}
          strokeWidth="2"
          strokeLinejoin="round"
          strokeLinecap="round"
        />

        {side === 'front' ? (
          <g fill="none" stroke={PRINTOUT_COLORS.silhouetteStroke} strokeWidth="1.4" strokeLinecap="round">
            <path d="M 76 93 Q 100 100 124 93" />
            <circle cx="100" cy="178" r="2" fill={PRINTOUT_COLORS.silhouetteStroke} />
            <path d="M 75 292 Q 82 287 89 292" />
            <path d="M 111 292 Q 118 287 125 292" />
          </g>
        ) : (
          <g fill="none" stroke={PRINTOUT_COLORS.silhouetteStroke} strokeWidth="1.4" strokeLinecap="round">
            <path d="M 83 34 Q 100 22 117 34" />
            <path d="M 100 84 L 100 198" strokeDasharray="3 4" />
            <path d="M 74 102 Q 84 120 92 132" />
            <path d="M 126 102 Q 116 120 108 132" />
            <path d="M 76 208 Q 100 218 124 208" />
            <path d="M 75 294 L 89 294" />
            <path d="M 111 294 L 125 294" />
          </g>
        )}

        {ticks.map((tick) => {
          const { cx, cy } = tickPctToSvgCoords(tick.xPct, tick.yPct);

          return (
            <g key={tick.id} data-tick-pin={tick.sequenceNumber}>
              <circle
                cx={cx}
                cy={cy}
                r="10.5"
                fill={PRINTOUT_COLORS.dangerBorder}
                stroke={PRINTOUT_COLORS.paper}
                strokeWidth="2"
              />
              <text
                x={cx}
                y={cy + 3.5}
                textAnchor="middle"
                fill={PRINTOUT_COLORS.paper}
                fontSize="10"
                fontWeight="700"
                fontFamily="Noto Sans, Liberation Sans, Arial, sans-serif"
              >
                {tick.sequenceNumber}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

// Single-child A4 departure Tick slip handed to parents on departure day: renders vector front/back SVG body
// diagram with active numbered pins (#1, #2...), found dates, removal status, and a calm 30-day watch note.
export function TickDepartureSlipDocument({
  letterhead,
  turnusName,
  turnusDatesLabel,
  generatedAtLabel,
  model,
}: TickDepartureSlipDocumentProps & { letterhead: Letterhead }) {
  return (
    <PortraitPrintoutLayout
      title={`Přehled klíšťat - ${model.participant.lastName} ${model.participant.firstName}`}
      extraStyles={STYLES}
    >
      <div className="slip" data-tick-slip-participant={model.participant.id}>
        <PrintoutHeader
          letterhead={letterhead}
          title="Přehled klíšťat při odjezdu"
          meta={
            <>
              <div>
                <strong>{turnusName}</strong> ({turnusDatesLabel})
              </div>
              <div>Vystaveno {generatedAtLabel}</div>
            </>
          }
        />

        <div className="child-box">
          <div>
            <div className="child-name">
              {model.participant.firstName} {model.participant.lastName}
            </div>
            <div className="child-meta">
              {model.participant.birthDate === null
                ? null
                : `Datum narození: ${czechDate(model.participant.birthDate)}`}
              {model.participant.birthDate !== null && model.participant.oddilName !== null ? ' · ' : null}
              {model.participant.oddilName === null ? null : `Oddíl: ${model.participant.oddilName}`}
            </div>
          </div>
          <div className="child-meta tabular">
            Počet evidovaných klíšťat: <strong>{model.activeTicks.length}</strong>
          </div>
        </div>

        <div className="diagrams">
          <BodyDiagramSvg side="front" ticks={model.frontTicks} />
          <BodyDiagramSvg side="back" ticks={model.backTicks} />
        </div>

        {model.activeTicks.length === 0 ? (
          <p style={{ padding: '12pt 0', color: PRINTOUT_COLORS.muted, fontStyle: 'italic' }}>
            Během turnusu nebylo u tohoto účastníka evidováno žádné aktivní klíště.
          </p>
        ) : (
          <table className="ticks">
            <thead>
              <tr>
                <th style={{ width: '12%' }}>Číslo</th>
                <th style={{ width: '32%' }}>Datum a čas nálezu</th>
                <th style={{ width: '24%' }}>Strana</th>
                <th style={{ width: '32%' }}>Stav odstranění</th>
              </tr>
            </thead>
            <tbody>
              {model.activeTicks.map((tick) => (
                <tr key={tick.id} data-tick-row={tick.sequenceNumber}>
                  <td className="tabular">
                    <strong>#{tick.sequenceNumber}</strong>
                  </td>
                  <td className="tabular">{czechDateTime(new Date(tick.foundAt))}</td>
                  <td>{TICK_SIDE_LABELS[tick.side]}</td>
                  <td>{TICK_REMOVAL_LABELS[tick.removalStatus]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        <div className="reminder-box" data-thirty-day-note="true">
          <div className="reminder-title">Doporučení pro rodiče - sledování po dobu 30 dnů</div>
          <p>
            Klíště bylo odstraněno a místo vydezinfikováno. Přisátí klíštěte je na táboře v přírodě běžné a ve většině
            případů nezpůsobí žádné potíže. Pro klid a jistotu prosím označená místa doma sledujte po dobu{' '}
            <strong>30 dnů</strong>. Pokud se objeví rozšiřující se zarudlá skvrna (často s bledším středem), zvýšená
            teplota, únava nebo jiné potíže podobné chřipce, kontaktujte dětského lékaře a vezměte tento přehled s
            sebou.
          </p>
        </div>

        <div style={{ flex: 1 }} />
        <PrintoutFooter letterhead={letterhead} />
      </div>
    </PortraitPrintoutLayout>
  );
}
