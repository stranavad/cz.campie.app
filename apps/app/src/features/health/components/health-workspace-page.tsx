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
import { HealthIncidentComposerDialog } from '@/features/health/components/log/health-incident-composer-dialog';
import { HealthLogSection } from '@/features/health/components/log/health-log-section';
import { TickComposerDialog } from '@/features/health/components/log/tick-composer-dialog';
import { TickDepartureSlipCard } from '@/features/health/components/tick-departure-slip-card';
import {
  matchesParticipantSearch,
  matchesTriageFilter,
  TRIAGE_FILTERS,
  type TriageFilter,
} from '@/features/health/helpers/health-triage.helper';
import { toast } from '@/lib/toast';
import { cn } from '@/lib/utils';

type WorkspaceTab = 'listy' | 'denik';

interface HealthWorkspacePageProps {
  initialParticipantId?: string;
  initialTurnusId?: string;
  initialTab?: WorkspaceTab;
  onTabChange?: (tab: WorkspaceTab) => void;
  onOpenParticipantRecord?: (participantId: string) => void;
}

// Dedicated clinical workspace at /platform/zdravotnik for admins with Health read/write (works without
// Registrations or Camp settings permissions). Hosts Zdravotní listy and Zdravotnický deník tabs showing
// only modules enabled on the Selected Turnus's Camp, defaulting to Zdravotnický deník once the Turnus
// has started unless a specific tab or Participant was deep-linked.
export function HealthWorkspacePage({
  initialParticipantId,
  initialTurnusId,
  initialTab,
  onTabChange,
  onOpenParticipantRecord,
}: HealthWorkspacePageProps) {
  const { t } = useTranslation('health');
  const { isSignedOut, isLoading: isMembershipLoading, membership } = useCurrentMembership();
  const { turnusId: selectedTurnusId, turnusy, isPending: isTurnusPending } = useSelectedTurnus();
  const [selectedTab, setSelectedTab] = useState<WorkspaceTab | null>(initialTab ?? null);
  const [syncedInitialTab, setSyncedInitialTab] = useState<WorkspaceTab | undefined>(initialTab);
  const [filter, setFilter] = useState<TriageFilter>('all');
  const [search, setSearch] = useState('');
  const [pickedParticipantId, setPickedParticipantId] = useState<string | null>(initialParticipantId ?? null);
  const [syncedInitialParticipantId, setSyncedInitialParticipantId] = useState<string | undefined>(
    initialParticipantId,
  );
  const [turnusOverride, setTurnusOverride] = useState<string | null>(initialTurnusId ?? null);
  const [syncedSelectedTurnusId, setSyncedSelectedTurnusId] = useState<string | null>(selectedTurnusId);
  const [quickIncidentParticipantId, setQuickIncidentParticipantId] = useState<string | null>(null);
  const [quickTickParticipantId, setQuickTickParticipantId] = useState<string | null>(null);

  // Follow explicit router search updates (e.g. clicking Zdravotník in the sidebar resets to the smart default).
  if (initialTab !== syncedInitialTab) {
    setSyncedInitialTab(initialTab);
    setSelectedTab(initialTab ?? null);
  }

  if (initialParticipantId !== syncedInitialParticipantId) {
    setSyncedInitialParticipantId(initialParticipantId);
    setPickedParticipantId(initialParticipantId ?? null);
  }

  // If the admin switches Selected Turnus in the sidebar, follow the new selection and re-apply its default tab.
  if (selectedTurnusId !== syncedSelectedTurnusId) {
    setSyncedSelectedTurnusId(selectedTurnusId);
    if (syncedSelectedTurnusId !== null) {
      if (turnusOverride !== null) {
        setTurnusOverride(null);
      }
      setPickedParticipantId(null);
      setSelectedTab(null);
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

  // Keep explicitly picked Participant valid for the current Turnus list (allowing deep-linked initialParticipantId
  // only while the list for its Turnus is still loading).
  const activeParticipantId =
    pickedParticipantId !== null &&
    (participants.some((item) => item.participantId === pickedParticipantId) ||
      (listQuery.isPending && pickedParticipantId === initialParticipantId))
      ? pickedParticipantId
      : null;

  // On desktop the detail pane opens the first visible Participant automatically instead of showing an empty
  // prompt; on mobile the list stays first until a Participant is tapped (unless there is only one).
  const isSingleParticipant = participants.length === 1 && visibleParticipants.length === 1;
  const detailParticipantId = activeParticipantId ?? visibleParticipants[0]?.participantId ?? null;

  const hasRecordsTab =
    listQuery.data === undefined
      ? false
      : listQuery.data.healthRecordEnabled || listQuery.data.healthDocumentTypes.length > 0;
  const hasLogTab = listQuery.data?.campHealthLogEnabled === true;

  // Before Turnus.startDate (or when deep-linked to a specific Participant), land on Zdravotní listy;
  // once the Turnus has started, default to Zdravotnický deník so camp-time logging takes zero tab switches.
  const defaultTab: WorkspaceTab =
    hasLogTab && (!hasRecordsTab || (listQuery.data?.turnusStarted === true && activeParticipantId === null))
      ? 'denik'
      : 'listy';
  const activeTab: WorkspaceTab | null =
    listQuery.data === undefined
      ? null
      : hasRecordsTab && hasLogTab
        ? (selectedTab ?? defaultTab)
        : hasLogTab && !hasRecordsTab
          ? 'denik'
          : 'listy';

  // Fetch the selected Participant's full Health record only while Zdravotní listy is active, avoiding
  // unnecessary fetches and spurious clinical view audit entries when landing on Zdravotnický deník.
  const detailQuery = useAdminParticipantHealthRecordQuery(
    organisationId,
    detailParticipantId,
    canRead && activeTab === 'listy',
  );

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

  function handleSelectTab(nextTab: WorkspaceTab) {
    setSelectedTab(nextTab);
    onTabChange?.(nextTab);
  }

  function handleOpenParticipantRecord(participantId: string) {
    setFilter('all');
    setSearch('');
    setPickedParticipantId(participantId);
    setSelectedTab('listy');
    onOpenParticipantRecord?.(participantId);
  }

  const filterCounts = Object.fromEntries(
    TRIAGE_FILTERS.map((key) => [key, participants.filter((item) => matchesTriageFilter(item, key)).length]),
  ) as Record<TriageFilter, number>;

  const canQuickLogCurrentParticipant =
    hasLogTab && canWrite && detailQuery.data !== undefined && detailQuery.data.participant.status === 'registered';

  const detailContent = detailQuery.isPending ? (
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
      <EmergencyHeaderCard
        detail={detailQuery.data}
        canReadRegistrations={canReadRegistrations}
        onNewIncident={
          canQuickLogCurrentParticipant
            ? () => setQuickIncidentParticipantId(detailQuery.data.participant.id)
            : undefined
        }
        onNewTick={
          canQuickLogCurrentParticipant ? () => setQuickTickParticipantId(detailQuery.data.participant.id) : undefined
        }
      />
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
  );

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

      {activeTab === null ? (
        listQuery.isError ? (
          <Alert variant="danger" role="alert">
            {t('error')}
          </Alert>
        ) : (
          <div className="flex flex-col gap-3">
            <Skeleton className="h-11 w-72 rounded-full" />
            <Skeleton className="h-24 w-full rounded-3xl" />
            <Skeleton className="h-24 w-full rounded-3xl" />
          </div>
        )
      ) : activeTab === 'denik' ? (
        <HealthLogSection
          key={effectiveTurnusId}
          organisationId={organisationId}
          turnusId={effectiveTurnusId}
          participants={participants}
          canWrite={canWrite}
          onOpenHealthRecord={hasRecordsTab ? handleOpenParticipantRecord : undefined}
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
          ) : isSingleParticipant ? (
            <div className="flex min-w-0 flex-col gap-5">{detailContent}</div>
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
                    selectedId={detailParticipantId}
                    onSelect={(id) => setPickedParticipantId(id)}
                  />
                )}
              </div>

              <div
                className={cn('flex min-w-0 flex-col gap-5', activeParticipantId === null ? 'hidden lg:flex' : 'flex')}
              >
                {detailParticipantId === null ? (
                  <Card className="p-8 text-center text-sm text-muted-foreground">{t('noMatches')}</Card>
                ) : (
                  <>
                    <div className="lg:hidden">
                      <Button type="button" variant="outline" size="sm" onClick={() => setPickedParticipantId(null)}>
                        <ArrowLeftIcon aria-hidden="true" className="size-4" />
                        {t('backToList')}
                      </Button>
                    </div>
                    {detailContent}
                  </>
                )}
              </div>
            </div>
          )}
        </>
      )}

      {hasLogTab && canWrite ? (
        <>
          <HealthIncidentComposerDialog
            open={quickIncidentParticipantId !== null}
            onOpenChange={(nextOpen) => {
              if (!nextOpen) {
                setQuickIncidentParticipantId(null);
              }
            }}
            organisationId={organisationId}
            turnusId={effectiveTurnusId}
            participants={participants}
            editingIncident={null}
            initialParticipantId={quickIncidentParticipantId}
            healthIncidentSharedEmailEnabled={listQuery.data?.healthIncidentSharedEmailEnabled === true}
            onSaved={() => toast.success(t('log.composer.saved'), { id: 'health-log-quick-incident' })}
          />
          <TickComposerDialog
            open={quickTickParticipantId !== null}
            onOpenChange={(nextOpen) => {
              if (!nextOpen) {
                setQuickTickParticipantId(null);
              }
            }}
            organisationId={organisationId}
            turnusId={effectiveTurnusId}
            participants={participants}
            initialParticipantId={quickTickParticipantId}
            onSaved={() => toast.success(t('log.tick.saved'), { id: 'health-log-quick-tick' })}
          />
        </>
      ) : null}
    </div>
  );
}
