import { HeartPulseIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { czechDate, czechDateTime } from '@repo/schema/shared';

import { EmptyState } from '@/components/empty-state';
import { PageSkeleton } from '@/components/page-skeleton';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { HealthRecordForm } from '@/features/portal/components/health-record/health-record-form';
import { HealthRecordReadonly } from '@/features/portal/components/health-record/health-record-readonly';
import { useHealthRecordPage } from '@/features/portal/components/health-record/use-health-record-page.hook';
import { ParticipantSwitch } from '@/features/portal/components/shared/participant-switch';
import { PortalBackHeader } from '@/features/portal/components/shared/portal-back-header';
import { PortalColumn } from '@/features/portal/components/shared/portal-column';
import { PortalLoginRedirect } from '@/features/portal/components/shared/portal-login-redirect';
import { HttpError } from '@/lib/api';

interface HealthRecordPageProps {
  registrationId: string;
  participantId?: string;
}

// Guardian portal Health record flow (`/portal/$registrationId/zdravotni-list?dite=<participantId>`).
export function HealthRecordPage({ registrationId, participantId }: HealthRecordPageProps) {
  const { t } = useTranslation('portal');
  const page = useHealthRecordPage(registrationId, participantId);
  const { query, selected } = page;

  if (query.error instanceof HttpError && query.error.status === 401) {
    return <PortalLoginRedirect />;
  }

  if (query.isPending) {
    return (
      <PortalColumn className="gap-4">
        <PortalBackHeader title={t('healthRecord.title')} />
        <PageSkeleton className="gap-4">
          <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(20rem,24rem)] lg:gap-6">
            <Skeleton className="h-72 rounded-3xl" />
            <Skeleton className="h-52 rounded-3xl" />
          </div>
        </PageSkeleton>
      </PortalColumn>
    );
  }

  if (query.error instanceof HttpError && query.error.status === 403) {
    return (
      <PortalColumn>
        <PortalBackHeader title={t('healthRecord.title')} />
        <Alert variant="warning" role="alert">
          {t('healthRecord.guardianOnly')}
        </Alert>
      </PortalColumn>
    );
  }

  if (query.error instanceof HttpError && query.error.status === 404) {
    return (
      <PortalColumn>
        <PortalBackHeader title={t('healthRecord.title')} />
        <EmptyState icon={<HeartPulseIcon />} title={t('healthRecord.unavailable')} />
      </PortalColumn>
    );
  }

  if (query.isError || selected === undefined) {
    return (
      <PortalColumn>
        <PortalBackHeader title={t('healthRecord.title')} />
        <Alert variant="danger" role="alert">
          {t('error')}
        </Alert>
      </PortalColumn>
    );
  }

  const data = query.data;
  const statusKey = selected.source === 'paper' ? 'paper' : selected.status;
  const badgeVariant =
    selected.status === 'filled' ? 'success' : selected.status === 'in_progress' ? 'warning' : 'outline';

  return (
    <PortalColumn className="gap-4">
      <PortalBackHeader
        title={t('healthRecord.title')}
        subtitle={t('participant', { first: selected.firstName, last: selected.lastName })}
      />
      <div className="flex flex-col gap-3 md:flex-row md:flex-wrap md:items-center md:justify-between">
        <ParticipantSwitch
          participants={page.switchParticipants}
          selectedId={selected.participantId}
          onSelect={page.select}
        />
        <div className="flex flex-wrap items-center justify-between gap-2 px-1 md:justify-end md:gap-3">
          <Badge variant={badgeVariant}>{t(`healthRecord.statuses.${statusKey}`)}</Badge>
          <span className="text-sm text-muted-foreground">
            {selected.completedAt !== null
              ? t('healthRecord.completedAt', { date: czechDateTime(selected.completedAt) })
              : data.completeByDate !== null
                ? t('healthRecord.completeBy', { date: czechDate(data.completeByDate) })
                : t('healthRecord.editableUntil', { date: czechDate(data.turnusStartDate) })}
          </span>
        </div>
      </div>
      {selected.locked ? (
        <HealthRecordReadonly registrationId={registrationId} contactPhone={data.contactPhone} record={selected} />
      ) : (
        <HealthRecordForm
          key={`${selected.participantId}-${selected.formVersionId}`}
          registrationId={registrationId}
          record={selected}
          copyableSiblings={page.copyableSiblings}
          onReload={async () => {
            const refreshed = await query.refetch();

            return refreshed.data?.participants.find((item) => item.participantId === selected.participantId);
          }}
        />
      )}
    </PortalColumn>
  );
}
