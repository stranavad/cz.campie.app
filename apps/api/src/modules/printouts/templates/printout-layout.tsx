import type { ReactNode } from 'react';

import type { Letterhead } from '../../../core/documents/document-layout.tsx';

export const PRINTOUT_COLORS = {
  paper: '#ffffff',
  text: '#1c1917',
  muted: '#57534e',
  subtle: '#78716c',
  border: '#d6d3d1',
  borderStrong: '#44403c',
  rule: '#e7e5e4',
  softBg: '#f5f5f4',
  silhouetteStroke: '#a8a29e',
  okBg: '#e4f4e6',
  okBorder: '#2e7d32',
  okText: '#1b5e20',
  dangerBg: '#fdeceb',
  dangerBorder: '#b91c1c',
  dangerText: '#991b1b',
  warningBg: '#fef3c7',
  warningBorder: '#b45309',
  warningText: '#92400e',
  male: '#1d4ed8',
  female: '#be185d',
} as const;

export const CONFIDENTIAL_HEALTH_STAMP = 'DŮVĚRNÉ - ZDRAVOTNÍ ÚDAJE · Po turnusu vrátit zdravotníkovi / skartovat';

const BASE_SHARED_STYLES = `
  * { box-sizing: border-box; }
  html, body {
    margin: 0;
    padding: 0;
    color: ${PRINTOUT_COLORS.text};
    font-family: 'Noto Sans', 'Liberation Sans', Arial, sans-serif;
    font-size: 9pt;
    line-height: 1.35;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  h1, h2, h3, p, ol, ul { margin: 0; }
  ol, ul { padding: 0; list-style: none; }
  tr, .avoid-break { break-inside: avoid; }
  .page-break { break-before: page; page-break-before: always; }
  .tabular { font-variant-numeric: tabular-nums; }
`;

const BASE_LANDSCAPE_STYLES = `
  @page { size: A4 landscape; margin: 9mm 10mm 10mm; }
  ${BASE_SHARED_STYLES}
`;

const BASE_PORTRAIT_STYLES = `
  @page { size: A4 portrait; margin: 11mm 12mm 12mm; }
  ${BASE_SHARED_STYLES}
`;

export function LandscapePrintoutLayout({
  title,
  extraStyles,
  children,
}: {
  title: string;
  extraStyles?: string;
  children: ReactNode;
}) {
  return (
    <html lang="cs">
      <head>
        <meta charSet="utf-8" />
        <title>{title}</title>
        <style dangerouslySetInnerHTML={{ __html: `${BASE_LANDSCAPE_STYLES}${extraStyles ?? ''}` }} />
      </head>
      <body>{children}</body>
    </html>
  );
}

export function PortraitPrintoutLayout({
  title,
  extraStyles,
  children,
}: {
  title: string;
  extraStyles?: string;
  children: ReactNode;
}) {
  return (
    <html lang="cs">
      <head>
        <meta charSet="utf-8" />
        <title>{title}</title>
        <style dangerouslySetInnerHTML={{ __html: `${BASE_PORTRAIT_STYLES}${extraStyles ?? ''}` }} />
      </head>
      <body>{children}</body>
    </html>
  );
}

export function PrintoutHeader({
  letterhead,
  title,
  meta,
}: {
  letterhead: Letterhead;
  title: string;
  meta: ReactNode;
}) {
  return (
    <header
      style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        gap: '10pt',
        paddingBottom: '5pt',
        marginBottom: '8pt',
        borderBottom: `1.5pt solid ${letterhead.accentColour}`,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: '8pt', minWidth: 0 }}>
        {letterhead.logo === null ? null : (
          <img src={letterhead.logo} alt="" style={{ height: '10mm', width: 'auto', flexShrink: 0 }} />
        )}
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: '8pt', fontWeight: 600, color: PRINTOUT_COLORS.muted }}>{letterhead.displayName}</div>
          <h1 style={{ fontSize: '14pt', fontWeight: 700, lineHeight: 1.15 }}>{title}</h1>
        </div>
      </div>
      <div style={{ textAlign: 'right', fontSize: '8.5pt', color: PRINTOUT_COLORS.muted, lineHeight: 1.35 }}>
        {meta}
      </div>
    </header>
  );
}

export function PrintoutFooter({ letterhead }: { letterhead: Letterhead }) {
  return (
    <footer
      style={{
        marginTop: '8pt',
        paddingTop: '4pt',
        borderTop: `0.5pt solid ${PRINTOUT_COLORS.rule}`,
        display: 'flex',
        justifyContent: 'space-between',
        gap: '10pt',
        fontSize: '7.5pt',
        color: PRINTOUT_COLORS.muted,
      }}
    >
      <span>
        <strong style={{ color: PRINTOUT_COLORS.text }}>{letterhead.legalName}</strong>
        {' · '}IČO {letterhead.ico}
        {' · '}
        {letterhead.address}
      </span>
      <span>{letterhead.displayName}</span>
    </footer>
  );
}
