import { Fragment } from 'react';

import { EMAIL_CLASS, EMAIL_PARAGRAPH, EmailLayout } from '../../../core/emails/email-layout.tsx';
import { defineEmail } from '../../../core/emails/email.service.ts';

export interface TurnusMessageEmailProps {
  readonly subject: string;
  readonly body: string;
}

/**
 * Plain-text paragraphs written by an admin: blank lines start a paragraph, single line breaks stay
 * line breaks, and no placeholders or HTML markup are interpreted.
 */
function PlainTextBody({ body }: { body: string }) {
  const paragraphs = body
    .replaceAll('\r\n', '\n')
    .split(/\n\s*\n/)
    .map((block) => block.trim())
    .filter((block) => block !== '');

  return paragraphs.map((block, index) => (
    <p key={index} className={EMAIL_CLASS.body} style={EMAIL_PARAGRAPH}>
      {block.split('\n').map((line, lineIndex) => (
        <Fragment key={lineIndex}>
          {lineIndex === 0 ? null : <br />}
          {line}
        </Fragment>
      ))}
    </p>
  ));
}

export const turnusMessageEmail = defineEmail<TurnusMessageEmailProps>({
  stream: 'notification',
  subject: ({ subject }) => subject,
  render: ({ brand, subject, body }) => (
    <EmailLayout brand={brand} title={subject} preview={subject}>
      <PlainTextBody body={body} />
    </EmailLayout>
  ),
});
