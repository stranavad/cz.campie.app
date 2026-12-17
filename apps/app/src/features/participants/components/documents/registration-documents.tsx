import { CircleAlertIcon, ExternalLinkIcon } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Alert } from '@/components/ui/alert';
import { Card, CardTitle } from '@/components/ui/card';
import {
  useDocumentReview,
  useDownloadDocumentUploadMutation,
  useRegistrationDocumentsQuery,
} from '@/features/participants/api/participants.queries';
import { DocumentRequirement } from '@/features/participants/components/documents/document-requirement';
import { InternalDocuments } from '@/features/participants/components/documents/internal-documents';
import { toast } from '@/lib/toast';

interface RegistrationDocumentsProps {
  organisationId: string;
  registrationId: string;
  canWrite: boolean;
  canReadHealth: boolean;
  canWriteHealth: boolean;
}

// Each child's handed-in documents to review, handing in on behalf or on paper, and Internal documents.
// Health-flagged requirements are reviewed with Health write and opened via the audited download endpoint
// with Health read; admins without Health read see status only.
export function RegistrationDocuments({
  organisationId,
  registrationId,
  canWrite,
  canReadHealth,
  canWriteHealth,
}: RegistrationDocumentsProps) {
  const { t } = useTranslation('participants');
  const { t: tCommon } = useTranslation();
  const documents = useRegistrationDocumentsQuery(organisationId, registrationId);
  const action = useDocumentReview(organisationId, registrationId, (run: () => Promise<unknown>) => run());
  const downloadUpload = useDownloadDocumentUploadMutation(organisationId);
  // A link to open by hand when the browser blocked the new tab.
  const [blocked, setBlocked] = useState<string | null>(null);
  // One action at a time for the whole card, each reading the documents again when it settles.
  const run = (job: () => Promise<unknown>, onSuccess?: () => void) =>
    action.mutate(job, {
      onSuccess: () => {
        toast.success(tCommon('toast.saved'), { id: 'reg-documents' });
        onSuccess?.();
      },
    });
  const openHealthUpload = (uploadId: string) => {
    const tab = window.open('', '_blank');

    if (tab !== null) {
      tab.opener = null;
    }

    downloadUpload.mutate(uploadId, {
      onSuccess: ({ url }) => (tab === null ? setBlocked(url) : tab.location.assign(url)),
      onError: () => tab?.close(),
    });
  };

  if (documents.isError) {
    return (
      <Alert variant="danger" role="alert">
        <CircleAlertIcon aria-hidden="true" />
        {t('documents.loadFailed')}
      </Alert>
    );
  }

  if (documents.data === undefined) {
    return null;
  }

  const { requirements, participants } = documents.data;

  return (
    <Card>
      <CardTitle>{t('documents.title')}</CardTitle>
      {participants.map((participant) => (
        <div key={participant.id} className="flex flex-col gap-3">
          {participants.length > 1 ? (
            <h3 className="text-[13px] font-medium text-muted-foreground">
              {t('name', { first: participant.firstName, last: participant.lastName })}
            </h3>
          ) : null}
          {requirements.length === 0 ? null : (
            <ul className="flex flex-col divide-y divide-border-subtle text-sm">
              {requirements.map((requirement) => (
                <DocumentRequirement
                  key={requirement.id}
                  organisationId={organisationId}
                  params={{ registrationId, participantId: participant.id, documentTypeId: requirement.id }}
                  name={requirement.name}
                  health={requirement.health}
                  uploads={participant.uploads[requirement.id] ?? []}
                  canWrite={requirement.health ? canWriteHealth : canWrite}
                  canOpenHealth={canReadHealth}
                  onOpenUpload={openHealthUpload}
                  isOpeningUpload={downloadUpload.isPending}
                  run={run}
                  isBusy={action.isPending}
                />
              ))}
            </ul>
          )}
          <InternalDocuments
            organisationId={organisationId}
            registrationId={registrationId}
            participantId={participant.id}
            documents={participant.internal}
            canWrite={canWrite}
            run={run}
            isBusy={action.isPending}
            onBlocked={setBlocked}
          />
        </div>
      ))}
      {action.isError ? <p className="text-sm text-destructive">{t('documents.actionFailed')}</p> : null}
      {downloadUpload.isError ? <p className="text-sm text-destructive">{t('documents.openFailed')}</p> : null}
      {blocked === null ? null : (
        <a
          href={blocked}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1.5 self-start text-sm font-semibold underline"
        >
          <ExternalLinkIcon aria-hidden="true" className="size-4" />
          {t('documents.openBlocked')}
        </a>
      )}
    </Card>
  );
}
