import { Link, useNavigate } from '@tanstack/react-router';
import { ChevronLeftIcon, LockIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { EmptyState } from '@/components/empty-state';
import { PageHeader } from '@/components/page-header';
import { Alert } from '@/components/ui/alert';
import { buttonVariants } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { LoginRedirect, membershipAllows, useCurrentMembership } from '@/core/account';
import { useVedouciDetailQuery } from '@/features/vedouci/api/vedouci.queries';
import { VedouciDocumentsCard } from '@/features/vedouci/components/vedouci-documents-card';
import { VedouciPersonalCard } from '@/features/vedouci/components/vedouci-personal-card';
import { VedouciTurnusyCard } from '@/features/vedouci/components/vedouci-turnusy-card';
import { VedouciVypisCard } from '@/features/vedouci/components/vedouci-vypis-card';

interface VedouciDetailPageProps {
  vedouciId: string;
}

export function VedouciDetailPage({ vedouciId }: VedouciDetailPageProps) {
  const { t } = useTranslation('vedouci');
  const navigate = useNavigate();
  const { isSignedOut, isLoading: isMembershipLoading, membership } = useCurrentMembership();

  const organisationId = membership?.organisation.id ?? '';
  const canRead = membershipAllows(membership, 'vedouci', 'read');
  const canWrite = membershipAllows(membership, 'vedouci', 'write');
  const detailQuery = useVedouciDetailQuery(organisationId, vedouciId, canRead);

  if (isSignedOut) {
    return <LoginRedirect />;
  }

  if (isMembershipLoading) {
    return (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-10 w-48" />
        <Skeleton className="h-72 w-full rounded-3xl" />
      </div>
    );
  }

  if (!canRead) {
    return <EmptyState icon={<LockIcon />} title={t('noAccess')} />;
  }

  const vedouci = detailQuery.data;

  const backLink = (
    <Link to="/platform/vedouci" className={buttonVariants({ variant: 'back' })}>
      <ChevronLeftIcon aria-hidden="true" className="size-4" />
      {t('backToList')}
    </Link>
  );

  return (
    <div className="flex min-w-0 flex-col gap-5">
      {vedouci !== undefined ? (
        <PageHeader
          eyebrow={backLink}
          title={t('fullName', { first: vedouci.firstName, last: vedouci.lastName })}
          description={vedouci.role ?? undefined}
        />
      ) : (
        backLink
      )}

      {detailQuery.isPending ? (
        <div className="flex flex-col gap-4">
          <Skeleton className="h-64 w-full rounded-3xl" />
          <Skeleton className="h-48 w-full rounded-3xl" />
        </div>
      ) : detailQuery.isError || vedouci === undefined ? (
        <Alert variant="danger" role="alert">
          {t('detailLoadError')}
        </Alert>
      ) : (
        <>
          {canWrite ? null : <Alert variant="info">{t('readOnly')}</Alert>}

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <VedouciPersonalCard
              key={`${vedouci.id}-${vedouci.updatedAt}`}
              organisationId={organisationId}
              vedouci={vedouci}
              canWrite={canWrite}
              onDeleted={() => void navigate({ to: '/platform/vedouci' })}
            />
            <div className="flex flex-col gap-5">
              <VedouciTurnusyCard
                key={`${vedouci.id}-${vedouci.turnusAssignments.map(({ turnusId }) => turnusId).join(',')}`}
                organisationId={organisationId}
                vedouci={vedouci}
                canWrite={canWrite}
              />
              <VedouciDocumentsCard organisationId={organisationId} vedouci={vedouci} canWrite={canWrite} />
            </div>
          </div>

          <VedouciVypisCard organisationId={organisationId} vedouci={vedouci} canWrite={canWrite} />
        </>
      )}
    </div>
  );
}
