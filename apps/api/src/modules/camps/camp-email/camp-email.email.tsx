import type { ReactNode } from 'react';

import { EmailAction, EmailLayout, EmailLink, EmailText } from '../../../core/emails/email-layout.tsx';
import { defineEmail, type EmailTemplate } from '../../../core/emails/email.service.ts';

export interface CampEmailProps {
  readonly subject: string;
  readonly text: string;
  readonly values: Readonly<Record<string, string>>;
  // The platform's fixed parts, in this order below the text: the payment block with its QR code, and the
  // button's link (a login link).
  readonly actionHref?: string;
  readonly payment?: ReactNode;
  // A platform-worded list below the text, such as what is still open per child.
  readonly details?: ReactNode;
  // Where the guardian reads how their data are processed, while the Camp uses the platform's notice.
  readonly privacyNoticeHref?: string;
}

// The button each stream's emails carry: a login link signs in.
const ACTION_LABELS = { auth: 'Přihlásit se', notification: 'Otevřít portál' } as const;

/**
 * Build the email a Camp sends of a type in its stream: the Camp's own or default subject and text, with
 * placeholders filled, around the platform's fixed parts.
 * @param stream the type's stream
 */
function campEmail(stream: 'auth' | 'notification'): EmailTemplate<CampEmailProps> {
  return defineEmail<CampEmailProps>({
    stream,
    subject: ({ subject }) => subject,
    render: ({ brand, subject, text, values, actionHref, payment, details, privacyNoticeHref }) => (
      <EmailLayout brand={brand} title={subject} preview={subject}>
        <EmailText text={text} values={values} />
        {payment}
        {details}
        {actionHref === undefined ? null : <EmailAction href={actionHref} label={ACTION_LABELS[stream]} />}
        {privacyNoticeHref === undefined ? null : (
          <EmailLink href={privacyNoticeHref} label="Jak zpracováváme osobní údaje vaše a vašeho dítěte" />
        )}
      </EmailLayout>
    ),
  });
}

export const CAMP_EMAILS = { auth: campEmail('auth'), notification: campEmail('notification') };
