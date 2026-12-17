import { useTranslation } from 'react-i18next';

import type { Camp } from '@repo/schema/camps';

import { Alert } from '@/components/ui/alert';
import { Card } from '@/components/ui/card';
import { useNotificationEmailsForm } from '@/features/camps/components/email-texts-section/use-notification-emails-form.hook';

interface NotificationEmailsCardProps {
  organisationId: string;
  camp: Camp;
  canWrite: boolean;
}

// Who in the Camp's team hears of a new Registration, saved on its own.
export function NotificationEmailsCard({ organisationId, camp, canWrite }: NotificationEmailsCardProps) {
  const { t } = useTranslation('camps');
  const { form, failed } = useNotificationEmailsForm(organisationId, camp);

  return (
    <Card className="p-5 sm:p-5">
      <form
        noValidate
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          void form.handleSubmit();
        }}
      >
        <fieldset disabled={!canWrite} className="min-w-0">
          <form.AppField name="notificationEmails">
            {(field) => (
              <field.TextAreaField
                label={t('emails.notificationEmails')}
                description={t('emails.notificationEmailsHint')}
                rows={3}
              />
            )}
          </form.AppField>
        </fieldset>
        {failed ? (
          <Alert variant="danger" role="alert">
            {t('failure')}
          </Alert>
        ) : null}
        {canWrite ? (
          <form.AppForm>
            <form.UnsavedBar id={`notification-emails-${camp.id}`} label={t('emails.notificationEmails')} />
          </form.AppForm>
        ) : null}
      </form>
    </Card>
  );
}
