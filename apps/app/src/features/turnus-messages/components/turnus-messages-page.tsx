import { LockIcon, MailIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { czechDate } from '@repo/schema/shared';

import { EmptyState } from '@/components/empty-state';
import { PageHeader } from '@/components/page-header';
import { Alert } from '@/components/ui/alert';
import { Skeleton } from '@/components/ui/skeleton';
import { LoginRedirect, membershipAllows, useCurrentMembership } from '@/core/account';
import { useSelectedTurnus } from '@/core/selected-turnus';
import { useTurnusMessagesQuery } from '@/features/turnus-messages/api/turnus-messages.queries';
import { ComposeCard } from '@/features/turnus-messages/components/compose-card';
import { MessageHistoryList } from '@/features/turnus-messages/components/message-history-list';

export function TurnusMessagesPage() {
  const { t } = useTranslation('turnusMessages');
  const { isSignedOut, isLoading: isMembershipLoading, membership } = useCurrentMembership();
  const { turnusId, turnusy, isPending: isTurnusPending } = useSelectedTurnus();

  const organisationId = membership?.organisation.id ?? '';
  const canRead = membershipAllows(membership, 'registrations', 'read');
  const canWrite = membershipAllows(membership, 'registrations', 'write');
  const selectedTurnus = turnusy.find((item) => item.id === turnusId);

  const historyQuery = useTurnusMessagesQuery(organisationId, turnusId, canRead);

  if (isSignedOut) {
    return <LoginRedirect />;
  }

  if (isMembershipLoading || isTurnusPending) {
    return (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-10 w-48" />
        <Skeleton className="h-64 w-full rounded-3xl" />
      </div>
    );
  }

  if (!canRead) {
    return <EmptyState icon={<LockIcon />} title={t('noAccess')} />;
  }

  if (turnusId === null) {
    return <EmptyState icon={<MailIcon />} title={t('noTurnusy')} description={t('noTurnusyDescription')} />;
  }

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <PageHeader
        title={t('title')}
        description={
          selectedTurnus === undefined
            ? undefined
            : t('subtitle', {
                camp: selectedTurnus.campName,
                turnus: selectedTurnus.name,
                start: czechDate(selectedTurnus.startDate),
              })
        }
      />

      {canWrite ? (
        <ComposeCard key={turnusId} organisationId={organisationId} turnusId={turnusId} />
      ) : (
        <Alert variant="info">{t('readOnlyNotice')}</Alert>
      )}

      <MessageHistoryList
        messages={historyQuery.data}
        isPending={historyQuery.isPending}
        isError={historyQuery.isError}
      />
    </div>
  );
}
