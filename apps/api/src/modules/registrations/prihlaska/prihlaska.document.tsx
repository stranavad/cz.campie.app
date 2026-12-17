import type { ReactNode } from 'react';

import { brandColours } from '@repo/schema/organisations';
import type { PaymentInstructions } from '@repo/schema/payments';
import type { PriceLineKind } from '@repo/schema/pricing';
import { czk } from '@repo/schema/shared';

import { DocumentLayout, Fact } from '../../../core/documents/document-layout.tsx';
import type { DocumentTemplate } from '../../../core/documents/document.service.ts';

// A question of the form and its answer as printed, both cut to fit.
export interface PrihlaskaRow {
  readonly label: string;
  readonly value: string;
}

export interface PrihlaskaLine {
  readonly kind: PriceLineKind;
  // The form answer's label or the code; null for the platform's own wording of the kind.
  readonly label: string | null;
  // The Participant the line is for, or null for the whole Registration.
  readonly participant: string | null;
  readonly amount: number;
}

// The payment instructions as printed: dates written the Czech way, each QR platba as SVG markup.
export interface PrihlaskaPayment extends Omit<PaymentInstructions, 'qrPlatba' | 'balance'> {
  readonly qrSvg: string | null;
  // While it differs from the amount due now: the rest after the Deposits and all that is outstanding,
  // with the QR platba of all outstanding.
  readonly balance:
    (Omit<NonNullable<PaymentInstructions['balance']>, 'qrPlatba'> & { readonly qrSvg: string | null }) | null;
}

export interface PrihlaskaProps {
  readonly campName: string;
  readonly turnus: { readonly name: string; readonly dates: string; readonly place: string };
  readonly submittedAt: string;
  readonly participant: {
    readonly name: string;
    readonly birthDate: string;
    readonly answers: readonly PrihlaskaRow[];
  };
  readonly otherParticipants: readonly string[];
  readonly guardians: readonly { readonly name: string; readonly email: string; readonly phone: string | null }[];
  // The Registration's answers about its guardians, such as their address, and its other answers.
  readonly guardianAnswers: readonly PrihlaskaRow[];
  readonly registrationAnswers: readonly PrihlaskaRow[];
  readonly lines: readonly PrihlaskaLine[];
  readonly total: number;
  readonly payment: PrihlaskaPayment;
  readonly declarations: readonly { readonly text: string; readonly accepted: boolean }[];
}

const KIND_LABELS: Readonly<Record<PriceLineKind, string>> = {
  base_price: 'Základní cena',
  early_bird_price: 'Cena při včasném přihlášení',
  paid_extra: 'Příplatek',
  claimed_discount: 'Sleva',
  sibling_discount: 'Sourozenecká sleva',
  discount_code: 'Slevový kód',
  zero_floor: 'Vyrovnání na nulu',
};

// The frontend's stone neutrals: card edges, a checkbox's edge, and the near-black of a checked one.
const CARD_EDGE = '#e7e5e4';
const BOX_EDGE = '#948d86';
const CHECKED = '#1c1917';
// The checkbox's tick as a CSS image, so the markup's only SVGs stay the QR platby.
const TICK = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='white' stroke-width='3.5' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M20 6 9 17l-5-5'/%3E%3C/svg%3E")`;

// One A4 page whatever was answered: tighter margins, letterhead and spacing fit typical Registrations at
// full size without clipping, and a Chromium shrink-to-fit fallback scales unusually long forms down so
// nothing (especially Prohlášení) is cut off or spills onto a second page.
const pageStyles = (accentText: string) => `
  @page { size: A4; margin: 10mm 14mm 10mm; }
  .doc-header { padding-bottom: 5pt; margin-bottom: 7pt; }
  .doc-logo { height: 10mm; }
  .doc-display-name { font-size: 12pt; }
  .doc-legal { font-size: 7.5pt; line-height: 1.25; }
  .doc-title { font-size: 14pt; margin-bottom: 6pt; }
  .prihlaska {
    font-size: 8pt;
    line-height: 1.3;
    font-variant-numeric: tabular-nums;
  }
  .prihlaska h2 { font-size: 9pt; font-weight: 700; color: ${accentText}; margin: 6pt 0 2.5pt; }
  .prihlaska .card { border: 0.75pt solid ${CARD_EDGE}; border-radius: 5pt; padding: 1.5pt 8pt; }
  .prihlaska .card:empty { display: none; }
  .prihlaska .fact { padding: 1.25pt 0; }
  .prihlaska .fact:last-child { border-bottom: none; }
  .prihlaska .columns .fact-label { flex-basis: 28mm; }
  .prihlaska .columns { display: grid; grid-template-columns: 1fr 1fr; gap: 0 8pt; }
  .prihlaska .guardian + .guardian, .prihlaska .guardian + .fact { border-top: 0.75pt solid ${CARD_EDGE}; }
  .prihlaska .guardian .fact:first-child .fact-value { font-weight: 600; }
  .prihlaska .note { padding: 3pt 0 4pt; }
  .prihlaska table { width: 100%; border-collapse: collapse; margin: 1pt 0; }
  .prihlaska td { padding: 1.25pt 0; vertical-align: top; }
  .prihlaska td.amount { text-align: right; white-space: nowrap; }
  .prihlaska tr.total td { border-top: 0.75pt solid ${CARD_EDGE}; padding-top: 2.5pt; font-weight: 700; }
  .prihlaska .payment { display: flex; gap: 10pt; align-items: center; }
  .prihlaska .qrs { display: flex; gap: 5pt; padding: 2pt 0; }
  .prihlaska .qr { flex: 0 0 24mm; width: 24mm; margin: 0; text-align: center; font-size: 7pt; }
  .prihlaska .qr div { width: 24mm; height: 24mm; }
  .prihlaska .qr svg { width: 100%; height: 100%; }
  .prihlaska .declarations { padding: 1.5pt 0; }
  .prihlaska .declaration { display: flex; gap: 5pt; align-items: flex-start; padding: 1pt 0; line-height: 1.3; break-inside: avoid; }
  .prihlaska .checkbox {
    flex: 0 0 8.5pt;
    height: 8.5pt;
    margin-top: 1.2pt;
    border: 0.75pt solid ${BOX_EDGE};
    border-radius: 2pt;
  }
  .prihlaska .checkbox.checked {
    border-color: ${CHECKED};
    background: ${CHECKED} ${TICK} center / 6.5pt no-repeat;
  }
`;

// Runs in Gotenberg's Chromium before printing: leaves normal Přihlášky untouched and scales unusually dense
// ones to fit inside the 277 mm printable height of one A4 page (10 mm top and bottom margins).
const FIT_TO_ONE_PAGE_SCRIPT = `
  (function () {
    function fit() {
      document.body.style.zoom = '';
      var probe = document.createElement('div');
      probe.style.cssText = 'position:fixed;top:0;left:0;height:276mm;width:1px;visibility:hidden;pointer-events:none';
      document.body.appendChild(probe);
      var maxHeight = probe.getBoundingClientRect().height;
      probe.remove();
      var contentHeight = document.body.scrollHeight;
      if (maxHeight > 0 && contentHeight > maxHeight) {
        var scale = Math.max(0.55, Math.floor((maxHeight / contentHeight) * 990) / 1000);
        document.body.style.zoom = String(scale);
        var fittedHeight = document.body.getBoundingClientRect().height;
        if (fittedHeight > maxHeight) {
          var refined = Math.max(0.5, Math.floor((scale * (maxHeight / fittedHeight)) * 990) / 1000);
          document.body.style.zoom = String(refined);
        }
      }
    }
    fit();
    window.addEventListener('load', fit);
  })();
`;

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="keep-together">
      <h2>{title}</h2>
      <div className="card">{children}</div>
    </section>
  );
}

function Rows({ rows }: { rows: readonly PrihlaskaRow[] }) {
  return rows.map(({ label, value }, index) => (
    <Fact key={index} label={label}>
      {value}
    </Fact>
  ));
}

function Qr({ svg, caption }: { svg: string; caption: string }) {
  return (
    <figure className="qr">
      {/* The SVG is the QR library's own markup of the payment; nothing a guardian typed is markup in it. */}
      <div dangerouslySetInnerHTML={{ __html: svg }} />
      <figcaption>{caption}</figcaption>
    </figure>
  );
}

function Payment({ payment }: { payment: PrihlaskaPayment }) {
  const invoiced =
    payment.invoiced === null ? null : (
      <Fact label={`Fakturováno firmě ${payment.invoiced.companyName}`}>{czk(payment.invoiced.amount)}</Fact>
    );

  if (payment.account === null) {
    return (
      <>
        <Fact label="Variabilní symbol">{payment.variableSymbol}</Fact>
        {invoiced}
        <p className="note">Číslo účtu pro platbu pošle pořadatel tábora.</p>
      </>
    );
  }

  return (
    <div className="payment">
      <div style={{ flex: 1 }}>
        <Fact label="Způsob platby">Bankovní převod</Fact>
        <Fact label="Číslo účtu">{payment.account}</Fact>
        <Fact label="Variabilní symbol">{payment.variableSymbol}</Fact>
        <Fact label={payment.kind === 'deposit' ? 'Záloha k úhradě' : 'Částka k úhradě'}>{czk(payment.amount)}</Fact>
        {payment.dueDate === null || payment.amount === 0 ? null : <Fact label="Splatnost">{payment.dueDate}</Fact>}
        {payment.balance === null ? null : (
          <>
            <Fact label="Doplatek">
              {czk(payment.balance.amount)}
              {payment.balance.dueDate === null ? null : `, splatnost ${payment.balance.dueDate}`}
            </Fact>
            <Fact label="Nebo vše najednou">{czk(payment.balance.outstanding)}</Fact>
          </>
        )}
        {invoiced}
      </div>
      <div className="qrs">
        {payment.qrSvg === null ? null : (
          <Qr svg={payment.qrSvg} caption={payment.kind === 'deposit' ? 'Záloha' : 'K úhradě'} />
        )}
        {payment.balance === null || payment.balance.qrSvg === null ? null : (
          <Qr svg={payment.balance.qrSvg} caption="Vše najednou" />
        )}
      </div>
    </div>
  );
}

// The Přihláška of one Participant: a snapshot of the submission with its price and payment instructions.
// Wording is the platform's; camp data always follows a label, so it needs no declension.
export const PrihlaskaDocument: DocumentTemplate<PrihlaskaProps> = ({ letterhead, ...props }) => (
  <DocumentLayout letterhead={letterhead} title="Přihláška">
    <style dangerouslySetInnerHTML={{ __html: pageStyles(brandColours(letterhead.accentColour).accentText) }} />
    <div className="prihlaska">
      <div className="columns">
        <div className="card">
          <Fact label="Tábor">{props.campName}</Fact>
          <Fact label="Turnus">{props.turnus.name}</Fact>
          <Fact label="Termín">{props.turnus.dates}</Fact>
          <Fact label="Místo">{props.turnus.place}</Fact>
        </div>
        <div className="card">
          <Fact label="Dítě">{props.participant.name}</Fact>
          <Fact label="Datum narození">{props.participant.birthDate}</Fact>
          <Fact label="Odesláno">{props.submittedAt}</Fact>
        </div>
      </div>
      <Section title="Platba">
        <Payment payment={props.payment} />
      </Section>
      <Section title="Cena přihlášky">
        <table>
          <tbody>
            {props.lines.map((line, index) => (
              <tr key={index}>
                <td>
                  {line.label ?? KIND_LABELS[line.kind]}
                  {line.participant === null ? null : ` (${line.participant})`}
                </td>
                <td className="amount">{czk(line.amount)}</td>
              </tr>
            ))}
            <tr className="total">
              <td>Celkem</td>
              <td className="amount">{czk(props.total)}</td>
            </tr>
          </tbody>
        </table>
      </Section>
      <div className="columns">
        <Section title="Údaje o dítěti">
          <Rows rows={props.participant.answers} />
          {props.otherParticipants.length === 0 ? null : (
            <Fact label="Další děti v přihlášce">{props.otherParticipants.join(', ')}</Fact>
          )}
        </Section>
        <Section title="Zákonní zástupci">
          {props.guardians.map((guardian, index) => (
            <div key={index} className="guardian">
              <Fact label="Jméno">{guardian.name}</Fact>
              <Fact label="E-mail">{guardian.email}</Fact>
              {guardian.phone === null ? null : <Fact label="Telefon">{guardian.phone}</Fact>}
            </div>
          ))}
          <Rows rows={props.guardianAnswers} />
        </Section>
      </div>
      {props.registrationAnswers.length === 0 ? null : (
        <Section title="Další údaje">
          <Rows rows={props.registrationAnswers} />
        </Section>
      )}
      {props.declarations.length === 0 ? null : (
        <Section title="Prohlášení">
          <div className="declarations">
            {props.declarations.map((declaration, index) => (
              <div key={index} className="declaration">
                <span className={declaration.accepted ? 'checkbox checked' : 'checkbox'} />
                <span>{declaration.text}</span>
              </div>
            ))}
          </div>
        </Section>
      )}
    </div>
    <script dangerouslySetInnerHTML={{ __html: FIT_TO_ONE_PAGE_SCRIPT }} />
  </DocumentLayout>
);
