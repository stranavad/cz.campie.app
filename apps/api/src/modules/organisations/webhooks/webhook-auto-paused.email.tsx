import { EmailLayout, EmailText } from '../../../core/emails/email-layout.tsx';
import { defineEmail } from '../../../core/emails/email.service.ts';

export interface WebhookAutoPausedEmailProps {
  readonly organisation: string;
  readonly webhookName: string;
  readonly targetHost: string;
  readonly consecutiveFailures: string;
  readonly pausedAt: string;
}

// Alert sent on the 'auth' stream to every Owner when a Webhook is automatically paused after sustained failures.
export const WebhookAutoPausedEmail = defineEmail<WebhookAutoPausedEmailProps>({
  stream: 'auth',
  subject: ({ organisation }) => `Webhook v organizaci ${organisation} byl automaticky pozastaven`,
  render: ({ brand, organisation, webhookName, targetHost, consecutiveFailures, pausedAt }) => (
    <EmailLayout brand={brand} title="Webhook byl automaticky pozastaven" preview={organisation}>
      <EmailText
        text={
          'Organizace: {{organisation}}\nWebhook: {{webhookName}}\nCílový server: {{targetHost}}\nPočet po sobě jdoucích selhání: {{consecutiveFailures}}\nPozastaveno: {{pausedAt}}'
        }
        values={{ organisation, webhookName, targetHost, consecutiveFailures, pausedAt }}
      />
      <EmailText
        text="Doručování na tento webhook bylo automaticky pozastaveno, protože cílový server dlouhodobě neodpovídal úspěšně (HTTP 2xx)."
        values={{}}
      />
      <EmailText
        text="Zkontrolujte prosím historii doručení v nastavení organizace v {{productName}}, opravte cílový server a webhook znovu zapněte."
        values={{ productName: brand.productName }}
      />
    </EmailLayout>
  ),
});
