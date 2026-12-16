import { ArrowLeftIcon, HeartPulseIcon, LockIcon } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { czechDate } from '@repo/schema/shared';

import { EmptyState } from '@/components/empty-state';
import { PageHeader } from '@/components/page-header';
import { SearchInput } from '@/components/search-input';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { SegmentedControl, SegmentedControlItem } from '@/components/ui/segmented-control';
import { Skeleton } from '@/components/ui/skeleton';
import { LoginRedirect, membershipAllows, useCurrentMembership } from '@/core/account';
import { useSelectedTurnus } from '@/core/selected-turnus';
import {
  useAdminParticipantHealthRecordQuery,
  useTurnusHealthRecordsQuery,
} from '@/features/health/api/health.queries';
import { EmergencyHeaderCard } from '@/features/health/components/emergency-header-card';
import { HealthDocumentsSection } from '@/features/health/components/health-documents-section';
import { HealthRecordSection } from '@/features/health/components/health-record-section';
import { HealthTriageList } from '@/features/health/components/health-triage-list';
import { HealthLogSection } from '@/features/health/components/log/health-log-section';
import { TickDepartureSlipCard } from '@/features/health/components/tick-departure-slip-card';
import {
  matchesParticipantSearch,
  matchesTriageFilter,
  TRIAGE_FILTERS,
  type TriageFilter,
} from '@/features/health/helpers/health-triage.helper';
import { cn } from '@/lib/utils';

type WorkspaceTab = 'listy' | 'denik';

interface HealthWorkspacePageProps {
  initialParticipantId?: string;
  initialTurnusId?: string;
  initialTab?: WorkspaceTab;
  onTabChange?: (tab: WorkspaceTab) => void;
}

// Dedicated clinical workspace at /platform/zdravotnik for admins with Health read/write (works without
// Registrations or Camp settings permissions). Hosts Zdravotní listy and Zdravotnický deník tabs showing
// only modules enabled on the Selected Turnus's Camp.
export function HealthWorkspacePage({
  initialParticipantId,
  initialTurnusId,
  initialTab,
  onTabChange,
}: HealthWorkspacePageProps) {
  const { t } = useTranslation('health');
  const { isSignedOut, isLoading: isMembershipLoading, membership } = useCurrentMembership();
  const { turnusId: selectedTurnusId, turnusy, isPending: isTurnusPending } = useSelectedTurnus();
  const [selectedTab, setSelectedTab] = useState<WorkspaceTab | null>(initialTab ?? null);
  const [filter, setFilter] = useState<TriageFilter>('all');
  const [search, setSearch] = useState('');
  const [pickedParticipantId, setPickedParticipantId] = useState<string | null>(initialParticipantId ?? null);
  const [turnusOverride, setTurnusOverride] = useState<string | null>(initialTurnusId ?? null);
  const [syncedSelectedTurnusId, setSyncedSelectedTurnusId] = useState<string | null>(selectedTurnusId);

  // If the admin switches Selected Turnus in the sidebar after arriving via a deep link, follow the new selection.
  if (selectedTurnusId !== syncedSelectedTurnusId) {
    setSyncedSelectedTurnusId(selectedTurnusId);
    if (syncedSelectedTurnusId !== null && turnusOverride !== null) {
      setTurnusOverride(null);
    }
  }

  const organisationId = membership?.organisation.id ?? '';
  const canRead = membershipAllows(membership, 'health', 'read');
  const canWrite = membershipAllows(membership, 'health', 'write');
  const canReadRegistrations = membershipAllows(membership, 'registrations', 'read');
  const effectiveTurnusId =
    turnusOverride !== null && turnusy.some((item) => item.id === turnusOverride) ? turnusOverride : selectedTurnusId;

  const listQuery = useTurnusHealthRecordsQuery(organisationId, effectiveTurnusId, canRead);
  const participants = listQuery.data?.participants ?? [];
  const visibleParticipants = participants.filter(
    (item) => matchesTriageFilter(item, filter) && matchesParticipantSearch(item, search),
  );

  // Keep selected Participant valid for the current Turnus list (allowing deep-linked initialParticipantId only
  // while the list for its Turnus is still loading).
  const activeParticipantId =
    pickedParticipantId !== null &&
    (participants.some((item) => item.participantId === pickedParticipantId) ||
      (listQuery.isPending && pickedParticipantId === initialParticipantId))
      ? pickedParticipantId
      : null;

  const detailQuery = useAdminParticipantHealthRecordQuery(organisationId, activeParticipantId, canRead);

  if (isSignedOut) {
    return <LoginRedirect />;
  }

  if (isMembershipLoading || isTurnusPending) {
    return (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-10 w-48" />
        <Skeleton className="h-32 w-full rounded-3xl" />
      </div>
    );
  }

  if (!canRead) {
    return <EmptyState icon={<LockIcon />} title={t('noAccess')} />;
  }

  if (effectiveTurnusId === null) {
    return <EmptyState icon={<HeartPulseIcon />} title={t('noTurnusy')} />;
  }

  const hasRecordsTab =
    listQuery.data === undefined
      ? true
      : listQuery.data.healthRecordEnabled || listQuery.data.healthDocumentTypes.length > 0;
  const hasLogTab = listQuery.data?.campHealthLogEnabled === true;

  const activeTab: WorkspaceTab =
    hasRecordsTab && hasLogTab ? (selectedTab ?? 'listy') : hasLogTab && !hasRecordsTab ? 'denik' : 'listy';

  function handleSelectTab(nextTab: WorkspaceTab) {
    setSelectedTab(nextTab);
    onTabChange?.(nextTab);
  }

  const filterCounts = Object.fromEntries(
    TRIAGE_FILTERS.map((key) => [key, participants.filter((item) => matchesTriageFilter(item, key)).length]),
  ) as Record<TriageFilter, number>;

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <PageHeader
        title={t('title')}
        description={
          listQuery.data === undefined
            ? undefined
            : t('subtitle', {
                camp: listQuery.data.turnus.campName,
                turnus: listQuery.data.turnus.name,
                start: czechDate(listQuery.data.turnus.startDate),
                end: czechDate(listQuery.data.turnus.endDate),
              })
        }
      />

      {hasRecordsTab && hasLogTab ? (
        <SegmentedControl className="self-start" aria-label={t('tabs.label')}>
          <SegmentedControlItem selected={activeTab === 'listy'} onClick={() => handleSelectTab('listy')}>
            {t('tabs.records')}
          </SegmentedControlItem>
          <SegmentedControlItem selected={activeTab === 'denik'} onClick={() => handleSelectTab('denik')}>
            {t('tabs.log')}
          </SegmentedControlItem>
        </SegmentedControl>
      ) : null}

      {activeTab === 'denik' ? (
        <HealthLogSection
          key={effectiveTurnusId}
          organisationId={organisationId}
          turnusId={effectiveTurnusId}
          participants={participants}
          canWrite={canWrite}
        />
      ) : (
        <>
          {listQuery.data !== undefined && !listQuery.data.healthRecordEnabled ? (
            <Alert variant="info">{t('moduleDisabledBanner')}</Alert>
          ) : listQuery.data !== undefined && !listQuery.data.healthRecordPublished ? (
            <Alert variant="info">{t('formUnpublishedBanner')}</Alert>
          ) : null}

          <div className="flex min-w-0 flex-col gap-3">
            <fieldset
              className="scrollbar-none -mx-4 flex min-w-0 flex-nowrap gap-2 overflow-x-auto border-0 px-4 py-0 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0"
              aria-label={t('title')}
            >
              {TRIAGE_FILTERS.map((key) => {
                const active = filter === key;

                return (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setFilter(key)}
                    className={cn(
                      'inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-2 rounded-full border px-3.5 text-sm font-semibold whitespace-nowrap transition-colors',
                      active
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-control bg-card text-foreground hover:bg-muted',
                    )}
                  >
                    <span>{t(`filters.${key}`)}</span>
                    <span
                      className={cn(
                        'rounded-full px-2 py-0.5 text-xs',
                        active ? 'bg-primary-foreground/20 text-primary-foreground' : 'bg-muted text-muted-foreground',
                      )}
                    >
                      {filterCounts[key]}
                    </span>
                  </button>
                );
              })}
            </fieldset>

            <div className="flex flex-wrap items-center gap-3">
              <SearchInput
                value={search}
                placeholder={t('searchPlaceholder')}
                className="w-full sm:max-w-sm"
                onChange={(event) => setSearch(event.target.value)}
              />
              {listQuery.data === undefined ? null : (
                <span className="text-sm text-muted-foreground">
                  {t('count', { count: visibleParticipants.length })}
                </span>
              )}
            </div>
          </div>

          {listQuery.isPending ? (
            <div className="flex flex-col gap-3">
              <Skeleton className="h-20 w-full rounded-2xl" />
              <Skeleton className="h-20 w-full rounded-2xl" />
              <Skeleton className="h-20 w-full rounded-2xl" />
            </div>
          ) : listQuery.isError ? (
            <Alert variant="danger" role="alert">
              {t('error')}
            </Alert>
          ) : participants.length === 0 ? (
            <EmptyState icon={<HeartPulseIcon />} title={t('empty')} />
          ) : (
            <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
              {/* On narrow screens, hide the list when a Participant is opened so the detail takes full width. */}
              <div
                className={cn('flex min-w-0 flex-col gap-3', activeParticipantId !== null ? 'hidden lg:flex' : 'flex')}
              >
                {visibleParticipants.length === 0 ? (
                  <Card className="p-6 text-center text-sm text-muted-foreground">{t('noMatches')}</Card>
                ) : (
                  <HealthTriageList
                    items={visibleParticipants}
                    selectedId={activeParticipantId}
                    onSelect={(id) => setPickedParticipantId(id)}
                  />
                )}
              </div>

              <div
                className={cn('flex min-w-0 flex-col gap-5', activeParticipantId === null ? 'hidden lg:flex' : 'flex')}
              >
                {activeParticipantId === null ? (
                  <Card className="p-8 text-center text-sm text-muted-foreground">{t('selectPrompt')}</Card>
                ) : (
                  <>
                    <div className="lg:hidden">
                      <Button type="button" variant="outline" size="sm" onClick={() => setPickedParticipantId(null)}>
                        <ArrowLeftIcon aria-hidden="true" className="size-4" />
                        {t('backToList')}
                      </Button>
                    </div>

                    {detailQuery.isPending ? (
                      <div className="flex flex-col gap-4">
                        <Skeleton className="h-48 w-full rounded-3xl" />
                        <Skeleton className="h-64 w-full rounded-3xl" />
                      </div>
                    ) : detailQuery.isError || detailQuery.data === undefined ? (
                      <Alert variant="danger" role="alert">
                        {t('error')}
                      </Alert>
                    ) : (
                      <>
                        <EmergencyHeaderCard detail={detailQuery.data} canReadRegistrations={canReadRegistrations} />
                        <HealthRecordSection
                          key={detailQuery.data.participant.id}
                          organisationId={organisationId}
                          detail={detailQuery.data}
                          canWrite={canWrite}
                        />
                        <HealthDocumentsSection
                          key={detailQuery.data.participant.id}
                          organisationId={organisationId}
                          turnusId={detailQuery.data.turnus.id}
                          registrationId={detailQuery.data.participant.registrationId}
                          participantId={detailQuery.data.participant.id}
                          documents={detailQuery.data.healthDocuments}
                          canWrite={canWrite}
                          canGenerateDocuments={detailQuery.data.participant.status === 'registered'}
                        />
                        {hasLogTab && detailQuery.data.participant.status === 'registered' ? (
                          <TickDepartureSlipCard
                            key={`tick-slip-${detailQuery.data.participant.id}`}
                            organisationId={organisationId}
                            participantId={detailQuery.data.participant.id}
                          />
                        ) : null}
                      </>
                    )}
                  </>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
