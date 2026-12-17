import { FileTextIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { GuardianRegistration } from '@repo/schema/portal';

import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { GuardianGeneratedDocumentButton } from '@/core/pdf-jobs';

interface GeneratedDocumentsCardProps {
  registration: GuardianRegistration;
}

// Standalone on-demand pre-filled Posudek and Bezinfekčnost downloads per Registered child when the Camp's
// generatedDocuments module is enabled (works even when the Camp has no linked Document requirements).
export function GeneratedDocumentsCard({ registration }: GeneratedDocumentsCardProps) {
  const { t } = useTranslation('portal');
  const registered = registration.participants.filter(({ status }) => status === 'registered');

  if (!registration.camp.generatedDocuments || registered.length === 0) {
    return null;
  }

  return (
    <Card className="gap-4 px-5 py-5">
      <CardHeader className="p-0">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <FileTextIcon aria-hidden="true" className="size-4.5 text-brand-text" />
            <CardTitle>{t('generatedDocuments.title')}</CardTitle>
          </div>
          <CardDescription>{t('generatedDocuments.description')}</CardDescription>
        </div>
      </CardHeader>
      <div className={registered.length > 1 ? 'grid grid-cols-1 gap-3 md:grid-cols-2' : 'flex flex-col gap-3'}>
        {registered.map((participant) => (
          <div
            key={participant.id}
            className="flex flex-col gap-2 rounded-2xl border border-border-subtle bg-muted/30 p-3.5"
          >
            {registered.length > 1 ? (
              <span className="text-sm font-semibold">
                {t('participant', { first: participant.firstName, last: participant.lastName })}
              </span>
            ) : null}
            <div className="flex flex-wrap gap-2">
              <GuardianGeneratedDocumentButton
                registrationId={registration.id}
                participantId={participant.id}
                template="posudek"
                label={t('documents.generated.posudek')}
              />
              <GuardianGeneratedDocumentButton
                registrationId={registration.id}
                participantId={participant.id}
                template="bezinfekcnost"
                label={t('documents.generated.bezinfekcnost')}
              />
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}
