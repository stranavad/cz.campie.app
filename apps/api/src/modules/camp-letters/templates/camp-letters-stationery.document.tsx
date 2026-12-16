import { Fragment } from 'react';

import { countCampLetterLineBreaks, type CampLetterSheet } from '@repo/schema/camp-letters';

import type { Letterhead } from '../../../core/documents/document-layout.tsx';

// Intentionally omits writerEmail at the type level so a moderation email can never be rendered onto a letter PDF.
export interface StationeryLetterItem {
  readonly id: string;
  readonly participantFullName: string;
  readonly oddilName: string | null;
  readonly deliveryDateLabel: string;
  readonly recipientTitle: string;
  readonly body: string;
  readonly senderName: string | null;
  readonly photoDataUrl: string | null;
  readonly isTestSample?: boolean;
}

export interface CampLettersStationeryProps {
  readonly letterhead: Letterhead;
  readonly turnusName: string;
  readonly showOddil: boolean;
  readonly isTestSheet?: boolean;
  readonly sheets: readonly CampLetterSheet<StationeryLetterItem>[];
}

const STATIONERY_COLORS = {
  paper: '#ffffff',
  cream: '#fdfbf7',
  frameBorder: '#d6cec0',
  innerRule: '#e7e0d4',
  cutLine: '#a8a29e',
  text: '#1c1917',
  muted: '#57534e',
  subtle: '#78716c',
  stampBg: '#f7f3eb',
} as const;

// A4 portrait (210mm x 297mm) with zero @page margin so each .sheet-page controls exact symmetric horizontal
// margins (11mm left and 11mm right) and two stacked 148.25mm A5 landscape halves. Because the horizontal
// margins are strictly symmetric and each half occupies an identical vertical band, long-edge duplex flipping
// aligns top front with top back and bottom front with bottom back.
const STATIONERY_STYLES = `
  @page { size: A4 portrait; margin: 0; }
  * { box-sizing: border-box; }
  html, body {
    margin: 0;
    padding: 0;
    background: ${STATIONERY_COLORS.paper};
    color: ${STATIONERY_COLORS.text};
    font-family: 'Noto Sans', 'Liberation Sans', Arial, sans-serif;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  h1, h2, p { margin: 0; }
  .sheet-page {
    width: 210mm;
    height: 296.5mm;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    background: ${STATIONERY_COLORS.paper};
  }
  .sheet-page + .sheet-page {
    break-before: page;
    page-break-before: always;
  }
  .a5-half {
    position: relative;
    width: 210mm;
    height: 148.25mm;
    padding: 8mm 11mm 7.5mm 11mm;
    display: flex;
    flex-direction: column;
    overflow: hidden;
  }
  .a5-half-top {
    border-bottom: 0.6pt dashed ${STATIONERY_COLORS.cutLine};
  }
  .a5-half-bottom {
    padding: 7.5mm 11mm 8mm 11mm;
  }
  .cut-mark {
    position: absolute;
    left: 3.5mm;
    bottom: -2.6mm;
    font-size: 7.5pt;
    line-height: 1;
    color: ${STATIONERY_COLORS.cutLine};
    background: ${STATIONERY_COLORS.paper};
    padding: 0 1mm;
  }
`;

function DecorativePostageStamp({ accentColour }: { readonly accentColour: string }) {
  return (
    <div
      style={{
        flexShrink: 0,
        width: '21mm',
        height: '24mm',
        padding: '1.5mm',
        border: `1pt dashed ${accentColour}`,
        borderRadius: '1.5mm',
        background: STATIONERY_COLORS.stampBg,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'space-between',
        textAlign: 'center',
      }}
    >
      <span
        style={{
          fontSize: '5.5pt',
          fontWeight: 700,
          letterSpacing: '0.08em',
          color: accentColour,
          textTransform: 'uppercase',
        }}
      >
        Táborová
      </span>
      <svg width="30" height="24" viewBox="0 0 36 28" fill="none" aria-hidden="true" style={{ display: 'block' }}>
        <path
          d="M18 4L5 22H31L18 4Z"
          stroke={accentColour}
          strokeWidth="2"
          strokeLinejoin="round"
          fill={`${accentColour}1f`}
        />
        <path d="M18 11L13.5 22H22.5L18 11Z" stroke={accentColour} strokeWidth="1.4" strokeLinejoin="round" />
        <circle cx="28" cy="7.5" r="2.5" fill={accentColour} opacity="0.55" />
      </svg>
      <span
        style={{
          fontSize: '5.5pt',
          fontWeight: 700,
          letterSpacing: '0.08em',
          color: accentColour,
          textTransform: 'uppercase',
        }}
      >
        Pošta
      </span>
    </div>
  );
}

function FrontLetterHalf({
  letter,
  letterhead,
  turnusName,
  showOddil,
  isTestSheet,
  position,
}: {
  readonly letter: StationeryLetterItem | null;
  readonly letterhead: Letterhead;
  readonly turnusName: string;
  readonly showOddil: boolean;
  readonly isTestSheet: boolean;
  readonly position: 'top' | 'bottom';
}) {
  const halfClass = position === 'top' ? 'a5-half a5-half-top' : 'a5-half a5-half-bottom';

  if (letter === null) {
    return (
      <section className={halfClass} data-side="front" data-half={position} data-blank-front="true">
        {position === 'top' ? <span className="cut-mark">✂</span> : null}
      </section>
    );
  }

  const lineBreaks = countCampLetterLineBreaks(letter.body);
  const compactBody = letter.body.length > 760 || lineBreaks > 12;
  const oddilText = letter.oddilName === null ? 'Bez oddílu' : letter.oddilName;

  return (
    <section className={halfClass} data-side="front" data-half={position} data-letter-id={letter.id}>
      <article
        style={{
          flex: 1,
          minHeight: 0,
          display: 'flex',
          flexDirection: 'column',
          border: `1pt solid ${STATIONERY_COLORS.frameBorder}`,
          borderTop: `3pt solid ${letterhead.accentColour}`,
          borderRadius: '2.5mm',
          background: STATIONERY_COLORS.cream,
          padding: '5mm 6.5mm 4.5mm',
          gap: '3.5mm',
          overflow: 'hidden',
        }}
      >
        {/* Stationery header: Camp postmark + Oddíl sorting tag + decorative postage stamp */}
        <header
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            gap: '5mm',
            paddingBottom: '3mm',
            borderBottom: `0.75pt solid ${STATIONERY_COLORS.innerRule}`,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '3.5mm', minWidth: 0, flex: 1 }}>
            {letterhead.logo === null ? null : (
              <img
                src={letterhead.logo}
                alt=""
                style={{
                  height: '11mm',
                  width: 'auto',
                  maxWidth: '24mm',
                  objectFit: 'contain',
                  flexShrink: 0,
                }}
              />
            )}
            <div style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: '1mm' }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '2mm' }}>
                <span
                  style={{
                    fontSize: '8.5pt',
                    fontWeight: 700,
                    letterSpacing: '0.03em',
                    color: letterhead.accentColour,
                    textTransform: 'uppercase',
                  }}
                >
                  {letterhead.displayName}
                </span>
                {isTestSheet ? (
                  <span
                    style={{
                      fontSize: '6.5pt',
                      fontWeight: 700,
                      padding: '0.4mm 1.8mm',
                      borderRadius: '999px',
                      border: `0.75pt solid ${letterhead.accentColour}`,
                      color: letterhead.accentColour,
                    }}
                  >
                    ZKUŠEBNÍ LIST
                  </span>
                ) : null}
              </div>

              {/* Camp postmark: delivery date + current Oddíl resolved at print time */}
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  gap: '2.2mm',
                  fontSize: '7.5pt',
                  color: STATIONERY_COLORS.muted,
                }}
              >
                <span
                  style={{
                    display: 'inline-block',
                    padding: '0.4mm 2mm',
                    borderRadius: '999px',
                    border: `0.6pt solid ${STATIONERY_COLORS.frameBorder}`,
                    background: STATIONERY_COLORS.paper,
                    fontWeight: 600,
                    color: STATIONERY_COLORS.text,
                  }}
                >
                  Doručení: {letter.deliveryDateLabel}
                </span>
                {showOddil ? (
                  <span
                    style={{
                      display: 'inline-block',
                      padding: '0.4mm 2mm',
                      borderRadius: '999px',
                      border: `0.6pt solid ${letterhead.accentColour}`,
                      background: STATIONERY_COLORS.paper,
                      fontWeight: 700,
                      color: letterhead.accentColour,
                    }}
                  >
                    Oddíl: {oddilText}
                  </span>
                ) : null}
                <span>Pro: {letter.participantFullName}</span>
              </div>
            </div>
          </div>

          <DecorativePostageStamp accentColour={letterhead.accentColour} />
        </header>

        {/* Stylized recipient title and letter body */}
        <div
          style={{
            flex: 1,
            minHeight: 0,
            display: 'flex',
            flexDirection: 'column',
            gap: '2.5mm',
            overflow: 'hidden',
          }}
        >
          <h2
            style={{
              fontSize: '13pt',
              fontWeight: 700,
              lineHeight: 1.2,
              color: STATIONERY_COLORS.text,
            }}
          >
            {letter.recipientTitle}
          </h2>
          <p
            style={{
              flex: 1,
              minHeight: 0,
              fontSize: compactBody ? '8.5pt' : '9.6pt',
              lineHeight: compactBody ? 1.34 : 1.44,
              whiteSpace: 'pre-wrap',
              overflowWrap: 'anywhere',
              color: STATIONERY_COLORS.text,
              overflow: 'hidden',
            }}
          >
            {letter.body}
          </p>
        </div>

        {/* Footer: Turnus context on left, optional sender display name on right (never writerEmail) */}
        <footer
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'baseline',
            gap: '4mm',
            paddingTop: '2.5mm',
            borderTop: `0.6pt solid ${STATIONERY_COLORS.innerRule}`,
          }}
        >
          <span style={{ fontSize: '7pt', color: STATIONERY_COLORS.subtle }}>Táborová pošta · {turnusName}</span>
          {letter.senderName === null ? null : (
            <span
              style={{
                fontSize: '10pt',
                fontWeight: 700,
                fontStyle: 'italic',
                color: STATIONERY_COLORS.text,
                textAlign: 'right',
              }}
            >
              {letter.senderName}
            </span>
          )}
        </footer>
      </article>
      {position === 'top' ? <span className="cut-mark">✂</span> : null}
    </section>
  );
}

function BackPhotoHalf({
  letter,
  showOddil,
  isTestSheet,
  position,
}: {
  readonly letter: StationeryLetterItem | null;
  readonly showOddil: boolean;
  readonly isTestSheet: boolean;
  readonly position: 'top' | 'bottom';
}) {
  const halfClass = position === 'top' ? 'a5-half a5-half-top' : 'a5-half a5-half-bottom';

  if (letter === null || letter.photoDataUrl === null) {
    return (
      <section className={halfClass} data-side="back" data-half={position} data-blank-back="true">
        {position === 'top' ? <span className="cut-mark">✂</span> : null}
      </section>
    );
  }

  const oddilText = letter.oddilName === null ? 'Bez oddílu' : letter.oddilName;
  const microCaption = showOddil
    ? `${letter.participantFullName} · ${oddilText} · ${letter.deliveryDateLabel}`
    : `${letter.participantFullName} · ${letter.deliveryDateLabel}`;

  return (
    <section className={halfClass} data-side="back" data-half={position} data-letter-id={letter.id}>
      <div
        style={{
          flex: 1,
          minHeight: 0,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          alignItems: 'center',
          border: `0.75pt solid ${STATIONERY_COLORS.innerRule}`,
          borderRadius: '2.5mm',
          background: STATIONERY_COLORS.paper,
          padding: '4.5mm 6mm 3mm',
          gap: '2.5mm',
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            flex: 1,
            minHeight: 0,
            width: '100%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            overflow: 'hidden',
          }}
        >
          <img
            src={letter.photoDataUrl}
            alt=""
            style={{
              maxWidth: '100%',
              maxHeight: '113mm',
              width: 'auto',
              height: 'auto',
              objectFit: 'contain',
              borderRadius: '1.5mm',
            }}
          />
        </div>
        <div
          style={{
            width: '100%',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            fontSize: '7pt',
            color: STATIONERY_COLORS.subtle,
          }}
        >
          <span>{microCaption}</span>
          {isTestSheet ? <span>Kontrola oboustranného tisku (po delší straně)</span> : null}
        </div>
      </div>
      {position === 'top' ? <span className="cut-mark">✂</span> : null}
    </section>
  );
}

/**
 * Realistic 2x A5 landscape Camp letter stationery stacked vertically on A4 portrait sheets.
 * In duplex modes every front A4 page is immediately followed by its paired back A4 page, keeping top-to-top
 * and bottom-to-bottom alignment with blank halves for odd counts or letters without a photo.
 */
export function CampLettersStationeryDocument({
  letterhead,
  turnusName,
  showOddil,
  isTestSheet = false,
  sheets,
}: CampLettersStationeryProps) {
  return (
    <html lang="cs">
      <head>
        <meta charSet="utf-8" />
        <title>{`Táborová pošta - ${turnusName}`}</title>
        <style dangerouslySetInnerHTML={{ __html: STATIONERY_STYLES }} />
      </head>
      <body>
        {sheets.map((sheet) => (
          <Fragment key={sheet.sheetIndex}>
            <div className="sheet-page" data-page-side="front" data-sheet-index={sheet.sheetIndex}>
              <FrontLetterHalf
                letter={sheet.top}
                letterhead={letterhead}
                turnusName={turnusName}
                showOddil={showOddil}
                isTestSheet={isTestSheet}
                position="top"
              />
              <FrontLetterHalf
                letter={sheet.bottom}
                letterhead={letterhead}
                turnusName={turnusName}
                showOddil={showOddil}
                isTestSheet={isTestSheet}
                position="bottom"
              />
            </div>
            {sheet.includeBackPage ? (
              <div className="sheet-page" data-page-side="back" data-sheet-index={sheet.sheetIndex}>
                <BackPhotoHalf letter={sheet.top} showOddil={showOddil} isTestSheet={isTestSheet} position="top" />
                <BackPhotoHalf
                  letter={sheet.bottom}
                  showOddil={showOddil}
                  isTestSheet={isTestSheet}
                  position="bottom"
                />
              </div>
            ) : null}
          </Fragment>
        ))}
      </body>
    </html>
  );
}
