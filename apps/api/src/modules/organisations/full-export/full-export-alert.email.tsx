import { EmailLayout, EmailText } from '../../../core/emails/email-layout.tsx';
import { defineEmail } from '../../../core/emails/email.service.ts';

export interface OrganisationFullExportAlertProps {
  readonly organisation: string;
  readonly requestedBy: string;
  readonly requestedAt: string;
}

// Security notice sent on the 'auth' stream to every Owner of the Organisation whenever a full export starts.
export const OrganisationFullExportAlertEmail = defineEmail<OrganisationFullExportAlertProps>({
  stream: 'auth',
  subject: ({ organisation }) => `Spuštěn plný export dat organizace ${organisation}`,
  render: ({ brand, organisation, requestedBy, requestedAt }) => (
    <EmailLayout brand={brand} title="Spuštěn plný export dat organizace" preview={organisation}>
      <EmailText
        text={'Organizace: {{organisation}}\nŽadatel: {{requestedBy}}\nČas žádosti: {{requestedAt}}'}
        values={{ organisation, requestedBy, requestedAt }}
      />
      <EmailText
        text="Plný export obsahuje kompletní data organizace včetně přihlášek, plateb, zdravotních údajů, dokumentů a údajů o vedoucích. Archiv je uložen šifrovaně a odkaz ke stažení vyprší za 1 hodinu."
        values={{}}
      />
      <EmailText
        text="Pokud jste tento export nespouštěli vy ani jiný vlastník organizace, okamžitě změňte přístupová hesla a zkontrolujte historii změn."
        values={{}}
      />
    </EmailLayout>
  ),
});
