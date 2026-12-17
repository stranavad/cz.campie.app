import { EmailLayout, EmailText } from '../../../core/emails/email-layout.tsx';
import { defineEmail } from '../../../core/emails/email.service.ts';

export interface WebhookSensitiveEnabledEmailProps {
  readonly organisation: string;
  readonly actor: string;
  readonly webhookName: string;
  readonly targetHost: string;
  readonly enabledFlags: string;
  readonly occurredAt: string;
}

// Security alert sent on the 'auth' stream to every Owner whenever a Webhook enables 'full' sensitive payloads
// or short-lived file download URLs.
export const WebhookSensitiveEnabledEmail = defineEmail<WebhookSensitiveEnabledEmailProps>({
  stream: 'auth',
  subject: ({ organisation }) => `Webhook v organizaci ${organisation} přenáší citlivé údaje nebo odkazy ke stažení`,
  render: ({ brand, organisation, actor, webhookName, targetHost, enabledFlags, occurredAt }) => (
    <EmailLayout brand={brand} title="Zapnutý citlivý přenos dat přes webhook" preview={organisation}>
      <EmailText
        text={
          'Organizace: {{organisation}}\nWebhook: {{webhookName}}\nCílový server: {{targetHost}}\nZapnuté možnosti: {{enabledFlags}}\nProvedl: {{actor}}\nČas změny: {{occurredAt}}'
        }
        values={{ organisation, webhookName, targetHost, enabledFlags, actor, occurredAt }}
      />
      <EmailText
        text="Upozornění: Jakmile je webhook odeslán na cílový server, odeslaná data opouštějí {{productName}} a přestávají být pod ochranou {{productName}}. Za jejich další zpracování a zabezpečení na cílovém serveru odpovídá vaše organizace jako správce osobních údajů."
        values={{ productName: brand.productName }}
      />
      <EmailText
        text="Pokud jste tuto změnu neprováděli vy ani jiný vlastník organizace, okamžitě webhook pozastavte nebo smažte v nastavení organizace a zkontrolujte historii změn."
        values={{}}
      />
    </EmailLayout>
  ),
});
