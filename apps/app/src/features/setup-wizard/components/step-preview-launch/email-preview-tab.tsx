import { CheckCircle2Icon, MailIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { EMAIL_TYPE_SPECS } from '@repo/schema/emails';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { useAccountQuery } from '@/core/account';
import { useEmailTextsQuery, usePreviewEmailTextMutation, useSendTestEmailMutation } from '@/core/camps';
import { HttpError } from '@/lib/api';

interface EmailPreviewTabProps {
  organisationId: string;
  campId: string;
  canWrite: boolean;
  bankAccountSet: boolean;
}

// Tab (c): confirmation email preview rendered by the API using the Camp's real name, contact and bank account,
// plus a 1-click "Poslat zkušební e-mail mně" button.
export function EmailPreviewTab({ organisationId, campId, canWrite, bankAccountSet }: EmailPreviewTabProps) {
  const { t } = useTranslation('setupWizard');
  const account = useAccountQuery();
  const texts = useEmailTextsQuery(organisationId, campId);
  const previewMutation = usePreviewEmailTextMutation(organisationId, campId, 'registration_confirmation');
  const sendTestMutation = useSendTestEmailMutation(organisationId, campId, 'registration_confirmation');
  const [testState, setTestState] = useState<'sent' | 'throttled' | 'failed' | null>(null);

  const confirmation = texts.data?.find(({ type }) => type === 'registration_confirmation');
  const subjectDraft = confirmation?.subject ?? EMAIL_TYPE_SPECS.registration_confirmation.subject;
  const textDraft = confirmation?.text ?? EMAIL_TYPE_SPECS.registration_confirmation.text;
  const { mutate: loadPreview } = previewMutation;

  useEffect(() => {
    if (texts.isPending) {
      return;
    }

    loadPreview({ subject: subjectDraft, text: textDraft });
  }, [texts.isPending, subjectDraft, textDraft, loadPreview]);

  const sendTest = () => {
    setTestState(null);
    sendTestMutation.mutate(
      { subject: subjectDraft, text: textDraft },
      {
        onSuccess: () => setTestState('sent'),
        onError: (error) => {
          const code = error instanceof HttpError ? error.code : undefined;
          setTestState(code === 'requests_throttled' ? 'throttled' : 'failed');
        },
      },
    );
  };

  return (
    <div className="flex flex-col gap-4">
      {!bankAccountSet ? <Alert variant="warning">{t('step5.emailTab.noBankAccountHint')}</Alert> : null}

      {texts.isPending || previewMutation.isPending ? (
        <p className="py-8 text-muted-foreground">{t('step5.emailTab.loading')}</p>
      ) : previewMutation.data === undefined ? (
        <Alert variant="danger">{t('step5.emailTab.error')}</Alert>
      ) : (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm font-semibold break-words">
              {t('step5.emailTab.subject', { subject: previewMutation.data.subject })}
            </p>
            {canWrite ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={sendTestMutation.isPending}
                onClick={sendTest}
              >
                <MailIcon aria-hidden="true" />
                {sendTestMutation.isPending ? t('step5.emailTab.sendingTest') : t('step5.emailTab.sendTest')}
              </Button>
            ) : null}
          </div>

          {testState === 'sent' ? (
            <Alert variant="success">
              <CheckCircle2Icon aria-hidden="true" />
              <span>{t('step5.emailTab.testSent', { email: account.data?.email ?? '' })}</span>
            </Alert>
          ) : null}
          {testState === 'throttled' ? (
            <Alert variant="warning" role="alert">
              {t('step5.emailTab.testThrottled')}
            </Alert>
          ) : null}
          {testState === 'failed' ? (
            <Alert variant="danger" role="alert">
              {t('step5.emailTab.testFailed')}
            </Alert>
          ) : null}

          <iframe
            title={t('step5.emailTab.iframeTitle')}
            sandbox=""
            srcDoc={previewMutation.data.html}
            className="h-[32rem] w-full rounded-2xl border border-border bg-card"
          />
        </div>
      )}
    </div>
  );
}
