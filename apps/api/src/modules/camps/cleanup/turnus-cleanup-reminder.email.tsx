import { EmailAction, EmailLayout, EmailText } from '../../../core/emails/email-layout.tsx';
import { defineEmail } from '../../../core/emails/email.service.ts';

export interface TurnusCleanupReminderProps {
  organisation: string;
  camp: string;
  turnus: string;
  endDate: string;
  statutoryRetainUntil: string;
  cleanupUrl: string;
}

// Sent once to every Owner six months after a Turnus ends, when statutory records still remain to clean up.
export const TurnusCleanupReminderEmail = defineEmail<TurnusCleanupReminderProps>({
  stream: 'notification',
  subject: ({ turnus }) => `Připomínka vyčištění dat po turnusu ${turnus}`,
  render: ({ brand, organisation, camp, turnus, endDate, statutoryRetainUntil, cleanupUrl }) => (
    <EmailLayout brand={brand} title="Vyčištění dat po turnusu" preview={turnus}>
      <EmailText
        text={
          'Organizace: {{organisation}}\nTábor: {{camp}}\nTurnus: {{turnus}}\nKonec turnusu: {{endDate}}\nZákonná lhůta 6 měsíců uplynula: {{statutoryRetainUntil}}'
        }
        values={{ organisation, camp, turnus, endDate, statutoryRetainUntil }}
      />
      <EmailText
        text="Od skončení turnusu uplynula zákonná šestiměsíční lhůta pro uchovávání táborové a zdravotnické dokumentace (§ 11 odst. 1 písm. e) zákona č. 258/2000 Sb.). V nastavení turnusu nyní můžete bezpečně vyčistit zbývající osobní a zdravotní údaje účastníků."
        values={{}}
      />
      <EmailText
        text="Platby, faktury, cenové položky a celkové účetní přehledy zůstanou po vyčištění zachované."
        values={{}}
      />
      <EmailAction href={cleanupUrl} label="Otevřít vyčištění dat turnusu" />
    </EmailLayout>
  ),
});
