import { FileTextIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { EmptyState } from '@/components/empty-state';
import { PageSkeleton } from '@/components/page-skeleton';
import { Alert } from '@/components/ui/alert';
import { Skeleton } from '@/components/ui/skeleton';
import { DownloadList } from '@/features/portal/components/documents/download-list';
import { RequirementCard } from '@/features/portal/components/documents/requirement-card';
import { RequirementRow } from '@/features/portal/components/documents/requirement-row';
import { useDocumentsPage } from '@/features/portal/components/documents/use-documents-page.hook';
import { ParticipantSwitch } from '@/features/portal/components/shared/participant-switch';
import { PortalBackHeader } from '@/features/portal/components/shared/portal-back-header';
import { PortalColumn } from '@/features/portal/components/shared/portal-column';
import { PortalLoginRedirect } from '@/features/portal/components/shared/portal-login-redirect';
import { HttpError } from '@/lib/api';

interface DocumentsPageProps {
  registrationId: string;
  participantId?: string;
}

// A Registration's documents: what each child still hands in, in full; the rest as rows; and what the camp
// publishes to download.
export function DocumentsPage({ registrationId, participantId }: DocumentsPageProps) {
  const { t } = useTranslation('portal');
  const page = useDocumentsPage(registrationId, participantId);
  const { documents, selected } = page;

  if (documents.error instanceof HttpError && documents.error.status === 401) {
    return <PortalLoginRedirect />;
  }

  if (documents.isPending) {
    return (
      <PortalColumn className="gap-4">
        <PortalBackHeader title={t('documents.title')} />
        <PageSkeleton className="gap-4">
          <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,22rem)] lg:gap-6">
            <Skeleton className="h-52 rounded-3xl" />
            <Skeleton className="h-36 rounded-3xl" />
          </div>
        </PageSkeleton>
      </PortalColumn>
    );
  }

  if (documents.isError) {
    return (
      <PortalColumn>
        <PortalBackHeader title={t('documents.title')} />
        <Alert variant="danger" role="alert">
          {t('error')}
        </Alert>
      </PortalColumn>
    );
  }

  const { downloads, requirements, generatedDocumentsEnabled } = documents.data;
  const hasRequirements = requirements.length > 0;
  const hasDownloads = downloads.length > 0;
  const splitLayout = hasRequirements && hasDownloads;

  const requirementsPane = (
    <div className="flex min-w-0 flex-col gap-4">
      {page.toHandIn.length === 0 ? null : (
        <div
          className={
            !splitLayout && page.toHandIn.length >= 2
              ? 'grid grid-cols-1 items-start gap-4 lg:grid-cols-2'
              : 'flex flex-col gap-4'
          }
        >
          {page.toHandIn.map((requirement) => (
            <RequirementCard
              key={`${selected?.id ?? ''}-${requirement.id}`}
              registrationId={registrationId}
              requirement={requirement}
              participant={selected}
              generatedDocumentsEnabled={generatedDocumentsEnabled}
            />
          ))}
        </div>
      )}
      {selected === undefined || page.handedIn.length === 0 ? null : (
        <section className="flex flex-col gap-2.5 pt-1">
          <h2 className="px-1 text-[13px] font-bold text-muted-foreground">{t('documents.others')}</h2>
          <ul
            className={
              !splitLayout && page.handedIn.length >= 2
                ? 'grid grid-cols-1 gap-2.5 lg:grid-cols-2'
                : 'flex flex-col gap-2.5'
            }
          >
            {page.handedIn.map((requirement) => (
              <RequirementRow
                key={`${selected.id}-${requirement.id}`}
                registrationId={registrationId}
                requirement={requirement}
                participant={selected}
              />
            ))}
          </ul>
        </section>
      )}
    </div>
  );

  return (
    <PortalColumn className="gap-4">
      <PortalBackHeader
        title={t('documents.title')}
        subtitle={
          selected === undefined || !hasRequirements
            ? undefined
            : t('participant', { first: selected.firstName, last: selected.lastName })
        }
      />
      {!hasDownloads && !hasRequirements ? <EmptyState icon={<FileTextIcon />} title={t('documents.none')} /> : null}
      {!hasRequirements ? null : (
        <ParticipantSwitch participants={page.switchParticipants} selectedId={selected?.id} onSelect={page.select} />
      )}
      {splitLayout ? (
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,22rem)] lg:gap-6">
          {requirementsPane}
          <aside className="min-w-0 lg:sticky lg:top-6">
            <DownloadList downloads={downloads} className="lg:pt-0" />
          </aside>
        </div>
      ) : hasRequirements ? (
        <div className={page.toHandIn.length < 2 && page.handedIn.length < 2 ? 'max-w-3xl' : undefined}>
          {requirementsPane}
        </div>
      ) : (
        <DownloadList downloads={downloads} columns={2} className="pt-0" />
      )}
    </PortalColumn>
  );
}
