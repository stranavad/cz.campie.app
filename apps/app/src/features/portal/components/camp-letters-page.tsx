import { MailIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { czechDate } from '@repo/schema/shared';

import { EmptyState } from '@/components/empty-state';
import { PageSkeleton } from '@/components/page-skeleton';
import { Alert, AlertContent } from '@/components/ui/alert';
import { SegmentedControl, SegmentedControlItem } from '@/components/ui/segmented-control';
import { Skeleton } from '@/components/ui/skeleton';
import { brandAttributes } from '@/core/branding';
import { CampLetterComposer } from '@/features/portal/components/camp-letters/camp-letter-composer';
import { CampLetterList } from '@/features/portal/components/camp-letters/camp-letter-list';
import { CampLetterShareLinksCard } from '@/features/portal/components/camp-letters/camp-letter-share-links-card';
import { useCampLettersPage } from '@/features/portal/components/camp-letters/use-camp-letters-page.hook';
import { PortalBackHeader } from '@/features/portal/components/shared/portal-back-header';
import { PortalColumn } from '@/features/portal/components/shared/portal-column';
import { PortalLoginRedirect } from '@/features/portal/components/shared/portal-login-redirect';
import { HttpError } from '@/lib/api';

interface CampLettersPageProps {
  registrationId: string;
  participantId?: string;
}

export function CampLettersPage({ registrationId, participantId }: CampLettersPageProps) {
  const { t } = useTranslation('portal');
  const page = useCampLettersPage(registrationId, participantId);
  const { query, selected } = page;

  if (query.error instanceof HttpError && query.error.status === 401) {
    return <PortalLoginRedirect />;
  }

  if (query.isPending) {
    return (
      <PortalColumn className="gap-4">
        <PortalBackHeader title={t('campLetters.title')} />
        <PageSkeleton className="gap-4">
          <Skeleton className="h-56 rounded-3xl" />
          <Skeleton className="h-36 rounded-3xl" />
        </PageSkeleton>
      </PortalColumn>
    );
  }

  const data = query.data;
  const canWrite =
    data !== undefined &&
    selected !== undefined &&
    data.camp.campLettersEnabled &&
    data.windowState === 'open' &&
    selected.status === 'registered';

  return (
    <PortalColumn className="gap-4" {...(data === undefined ? {} : brandAttributes(data.camp.accentColour))}>
      <PortalBackHeader
        title={t('campLetters.title')}
        subtitle={
          selected === undefined ? undefined : t('participant', { first: selected.firstName, last: selected.lastName })
        }
      />

      {query.isError ? (
        <Alert variant="danger" role="alert">
          <AlertContent>{t('error')}</AlertContent>
        </Alert>
      ) : null}

      {data !== undefined && !data.camp.campLettersEnabled ? (
        <EmptyState icon={<MailIcon />} title={t('campLetters.disabled')} />
      ) : null}

      {data !== undefined && data.camp.campLettersEnabled ? (
        <>
          {page.switchParticipants.length >= 2 ? (
            <SegmentedControl aria-label={t('participantSwitch')} className="w-full sm:w-fit sm:max-w-full">
              {page.switchParticipants.map((participant) => (
                <SegmentedControlItem
                  key={participant.id}
                  selected={participant.id === selected?.id}
                  onClick={() => page.selectParticipant(participant.id)}
                  className="min-w-0 flex-1 justify-center px-3 text-[15px] sm:h-11 sm:flex-none sm:px-5"
                >
                  <span className="truncate">{participant.firstName}</span>
                </SegmentedControlItem>
              ))}
            </SegmentedControl>
          ) : null}

          {data.windowState === 'before' ? (
            <Alert variant="info">
              <AlertContent>{t('campLetters.windowBefore', { date: czechDate(data.opensOn) })}</AlertContent>
            </Alert>
          ) : null}

          {data.windowState === 'closed' ? (
            <Alert variant="info">
              <AlertContent>{t('campLetters.windowClosed')}</AlertContent>
            </Alert>
          ) : null}

          {selected !== undefined && selected.status === 'cancelled' ? (
            <Alert variant="warning">
              <AlertContent>{t('campLetters.cancelledParticipant')}</AlertContent>
            </Alert>
          ) : null}

          {canWrite ? (
            <CampLetterComposer
              key={`${selected.id}-${page.editingLetter?.id ?? 'new'}`}
              campName={data.camp.name}
              participantFirstName={selected.firstName}
              turnus={data.turnus}
              takenDates={selected.takenDates}
              dailyLimit={data.dailyLimit}
              now={page.now}
              editingLetter={page.editingLetter}
              requireRelativeIdentity={false}
              onSubmit={page.saveLetter}
              onCancelEdit={() => page.setEditingLetter(null)}
            />
          ) : null}

          {selected === undefined ? null : data.isLegalGuardian &&
            (data.camp.shareLinksEnabled ||
              selected.shareLinks.length > 0 ||
              selected.shareLinkPendingLetters.length > 0) ? (
            <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(20rem,25rem)] lg:gap-6">
              <CampLetterList
                letters={selected.ownLetters}
                canModify={canWrite}
                privacyNote={t('campLetters.list.privacyNote')}
                onEdit={page.setEditingLetter}
                onDelete={page.removeLetter}
              />
              <CampLetterShareLinksCard
                key={selected.id}
                registrationId={registrationId}
                participantId={selected.id}
                participantFirstName={selected.firstName}
                shareLinksEnabled={data.camp.shareLinksEnabled}
                canCreate={selected.status === 'registered' && data.windowState !== 'closed'}
                shareLinks={selected.shareLinks}
                pendingLetters={selected.shareLinkPendingLetters}
              />
            </div>
          ) : (
            <CampLetterList
              letters={selected.ownLetters}
              canModify={canWrite}
              privacyNote={t('campLetters.list.privacyNote')}
              columns={2}
              onEdit={page.setEditingLetter}
              onDelete={page.removeLetter}
            />
          )}
        </>
      ) : null}
    </PortalColumn>
  );
}
