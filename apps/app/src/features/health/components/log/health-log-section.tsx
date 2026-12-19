import { BugIcon, ClipboardPlusIcon, FileEditIcon, StethoscopeIcon, Trash2Icon } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { HealthIncidentEntry, ParticipantTickEntry, TickSide, TurnusHealthRecordItem } from '@repo/schema/health';

import { EmptyState } from '@/components/empty-state';
import { SearchInput } from '@/components/search-input';
import { SettingSwitch } from '@/components/setting-switch';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import {
  useCancelHealthIncidentMutation,
  useCancelParticipantTickMutation,
  useTurnusHealthLogQuery,
} from '@/features/health/api/health.queries';
import { CancelHealthLogDialog } from '@/features/health/components/log/cancel-health-log-dialog';
import { HealthIncidentCard } from '@/features/health/components/log/health-incident-card';
import { HealthIncidentComposerDialog } from '@/features/health/components/log/health-incident-composer-dialog';
import { HealthTickCard } from '@/features/health/components/log/health-tick-card';
import { ParticipantTickMapDialog } from '@/features/health/components/log/participant-tick-map-dialog';
import { TickComposerDialog } from '@/features/health/components/log/tick-composer-dialog';
import {
  clearIncidentDraft,
  incidentCreateDraftKey,
  listCreateIncidentDraftParticipants,
} from '@/features/health/helpers/health-log-draft.helper';
import {
  cancelledTickNumbersBefore,
  healthLogFailureKeyOf,
  isTransientSaveError,
  matchesLogEntrySearch,
} from '@/features/health/helpers/health-log.helper';

interface HealthLogSectionProps {
  organisationId: string;
  turnusId: string;
  participants: readonly TurnusHealthRecordItem[];
  canWrite: boolean;
  onOpenHealthRecord?: (participantId: string) => void;
}

type CancelTarget =
  | { readonly kind: 'incident'; readonly entry: HealthIncidentEntry }
  | { readonly kind: 'tick'; readonly entry: ParticipantTickEntry };

interface MapDialogState {
  readonly participantId: string;
  readonly participantName: string;
  readonly initialSide: TickSide;
}

// Unified Zdravotnický deník tab inside /platform/zdravotnik: fast search by child or Oddíl, sticky
// + Nový záznam & + Klíště actions (health: write), newest-first timeline merging Health incidents and
// Ticks, and "Zobrazit stornované" toggle.
export function HealthLogSection({
  organisationId,
  turnusId,
  participants,
  canWrite,
  onOpenHealthRecord,
}: HealthLogSectionProps) {
  const { t } = useTranslation('health');
  const [search, setSearch] = useState('');
  const [includeCancelled, setIncludeCancelled] = useState(false);

  const [incidentDialogOpen, setIncidentDialogOpen] = useState(false);
  const [incidentInitialParticipantId, setIncidentInitialParticipantId] = useState<string | null>(null);
  const [editingIncident, setEditingIncident] = useState<HealthIncidentEntry | null>(null);
  const [draftParticipantIds, setDraftParticipantIds] = useState<string[]>(() =>
    listCreateIncidentDraftParticipants(organisationId, turnusId),
  );
  const [tickDialogOpen, setTickDialogOpen] = useState(false);
  const [tickInitialParticipantId, setTickInitialParticipantId] = useState<string | null>(null);
  const [mapDialog, setMapDialog] = useState<MapDialogState | null>(null);
  const [cancelTarget, setCancelTarget] = useState<CancelTarget | null>(null);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [cancelCanRetry, setCancelCanRetry] = useState(false);

  const logQuery = useTurnusHealthLogQuery(organisationId, turnusId, { includeCancelled }, true);
  const cancelIncidentMutation = useCancelHealthIncidentMutation(organisationId, turnusId);
  const cancelTickMutation = useCancelParticipantTickMutation(organisationId, turnusId);

  const entries = logQuery.data?.entries ?? [];
  const visibleEntries = entries.filter((entry) => matchesLogEntrySearch(entry, search));
  const registeredParticipantIds = new Set(participants.map((item) => item.participantId));

  const ticksByParticipant = new Map<string, ParticipantTickEntry[]>();

  for (const entry of entries) {
    if (entry.kind !== 'tick') {
      continue;
    }

    const bucket = ticksByParticipant.get(entry.participantId);

    if (bucket === undefined) {
      ticksByParticipant.set(entry.participantId, [entry]);
    } else {
      bucket.push(entry);
    }
  }

  function refreshSavedDrafts() {
    setDraftParticipantIds(listCreateIncidentDraftParticipants(organisationId, turnusId));
  }

  function openNewIncident(participantId: string | null = null) {
    setEditingIncident(null);
    setIncidentInitialParticipantId(participantId);
    setIncidentDialogOpen(true);
  }

  function openCorrectIncident(entry: HealthIncidentEntry) {
    setEditingIncident(entry);
    setIncidentInitialParticipantId(null);
    setIncidentDialogOpen(true);
  }

  function handleDiscardSavedDraft(participantId: string) {
    clearIncidentDraft(incidentCreateDraftKey(organisationId, turnusId, participantId));
    refreshSavedDrafts();
  }

  function openNewTick(participantId: string | null = null) {
    setTickInitialParticipantId(participantId);
    setTickDialogOpen(true);
  }

  function openCancelDialog(target: CancelTarget) {
    setCancelError(null);
    setCancelCanRetry(false);
    setCancelTarget(target);
  }

  async function handleConfirmCancel(reason: string) {
    if (cancelTarget === null) {
      return;
    }

    setCancelError(null);
    setCancelCanRetry(false);

    try {
      if (cancelTarget.kind === 'incident') {
        await cancelIncidentMutation.mutateAsync({ incidentId: cancelTarget.entry.id, body: { reason } });
      } else {
        await cancelTickMutation.mutateAsync({ tickId: cancelTarget.entry.id, body: { reason } });
      }
      setCancelTarget(null);
    } catch (error) {
      setCancelCanRetry(isTransientSaveError(error));
      setCancelError(t(`log.failure.${healthLogFailureKeyOf(error)}`));
    }
  }

  const savedDrafts = canWrite
    ? draftParticipantIds.flatMap((participantId) => {
        const participant = participants.find((item) => item.participantId === participantId);

        if (participant === undefined) {
          return [];
        }

        return [
          {
            participantId,
            name: `${participant.lastName} ${participant.firstName}`,
          },
        ];
      })
    : [];

  return (
    <div className="flex min-w-0 flex-col gap-5">
      {/* Sticky mobile/desktop top controls: search + prominent + Nový záznam / + Klíště actions */}
      <div className="sticky top-[3.75rem] z-20 -mx-4 flex flex-col gap-3 border-b border-border bg-background px-4 py-3 sm:mx-0 sm:rounded-3xl sm:border sm:bg-card lg:top-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <SearchInput
            value={search}
            placeholder={t('log.searchPlaceholder')}
            className="w-full sm:max-w-sm"
            onChange={(event) => setSearch(event.target.value)}
          />

          {canWrite ? (
            <div className="grid grid-cols-2 gap-2 sm:flex sm:shrink-0">
              <Button type="button" onClick={() => openNewIncident(null)} className="min-h-11">
                <ClipboardPlusIcon aria-hidden="true" className="size-4" />
                <span>{t('log.actions.newIncident')}</span>
              </Button>
              <Button type="button" variant="outline" onClick={() => openNewTick(null)} className="min-h-11">
                <BugIcon aria-hidden="true" className="size-4" />
                <span>{t('log.actions.newTick')}</span>
              </Button>
            </div>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border-subtle pt-2.5">
          <SettingSwitch
            label={t('log.showCancelled')}
            checked={includeCancelled}
            onCheckedChange={setIncludeCancelled}
            className="min-h-9 text-sm"
          />
          {logQuery.data === undefined ? null : (
            <span className="text-xs text-muted-foreground">{t('log.count', { count: visibleEntries.length })}</span>
          )}
        </div>
      </div>

      {savedDrafts.length > 0 ? (
        <div className="flex flex-col gap-2 rounded-2xl border border-warning-foreground/20 bg-warning p-3.5 text-sm text-warning-foreground">
          <div className="flex items-center gap-2 font-bold">
            <FileEditIcon aria-hidden="true" className="size-4 shrink-0" />
            <span>{t('log.savedDrafts.title', { count: savedDrafts.length })}</span>
          </div>
          <ul className="flex flex-col gap-2">
            {savedDrafts.map((draft) => (
              <li
                key={draft.participantId}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-warning-foreground/15 bg-card px-3 py-2 text-foreground"
              >
                <span className="font-semibold">{draft.name}</span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <Button type="button" size="sm" onClick={() => openNewIncident(draft.participantId)}>
                    {t('log.savedDrafts.resume')}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    aria-label={t('log.savedDrafts.discardAria', { name: draft.name })}
                    onClick={() => handleDiscardSavedDraft(draft.participantId)}
                  >
                    <Trash2Icon aria-hidden="true" className="size-3.5" />
                    {t('log.savedDrafts.discard')}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {logQuery.isPending ? (
        <div className="flex flex-col gap-3">
          <Skeleton className="h-32 w-full rounded-3xl" />
          <Skeleton className="h-32 w-full rounded-3xl" />
          <Skeleton className="h-24 w-full rounded-3xl" />
        </div>
      ) : logQuery.isError ? (
        <Alert variant="danger" role="alert">
          {t('log.error')}
        </Alert>
      ) : entries.length === 0 ? (
        <EmptyState
          icon={<StethoscopeIcon />}
          title={t('log.emptyTitle')}
          description={canWrite ? t('log.emptyDescriptionWrite') : t('log.emptyDescriptionRead')}
        />
      ) : visibleEntries.length === 0 ? (
        <Card className="p-6 text-center text-sm text-muted-foreground">{t('log.noMatches')}</Card>
      ) : (
        <ol className="flex flex-col gap-3">
          {visibleEntries.map((entry) => {
            const openRecord =
              onOpenHealthRecord !== undefined && registeredParticipantIds.has(entry.participantId)
                ? () => onOpenHealthRecord(entry.participantId)
                : undefined;

            return (
              <li key={`${entry.kind}-${entry.id}`}>
                {entry.kind === 'incident' ? (
                  <HealthIncidentCard
                    organisationId={organisationId}
                    entry={entry}
                    canWrite={canWrite}
                    onCorrect={openCorrectIncident}
                    onCancel={(item) => openCancelDialog({ kind: 'incident', entry: item })}
                    onOpenHealthRecord={openRecord}
                  />
                ) : (
                  <HealthTickCard
                    entry={entry}
                    cancelledBefore={cancelledTickNumbersBefore(
                      entry.sequenceNumber,
                      ticksByParticipant.get(entry.participantId) ?? [entry],
                    )}
                    canWrite={canWrite}
                    onOpenBodyMap={(item) =>
                      setMapDialog({
                        participantId: item.participantId,
                        participantName: `${item.participantLastName} ${item.participantFirstName}`,
                        initialSide: item.side,
                      })
                    }
                    onCancel={(item) => openCancelDialog({ kind: 'tick', entry: item })}
                    onOpenHealthRecord={openRecord}
                  />
                )}
              </li>
            );
          })}
        </ol>
      )}

      {canWrite ? (
        <>
          <HealthIncidentComposerDialog
            open={incidentDialogOpen}
            onOpenChange={(nextOpen) => {
              setIncidentDialogOpen(nextOpen);
              if (!nextOpen) {
                refreshSavedDrafts();
              }
            }}
            organisationId={organisationId}
            turnusId={turnusId}
            participants={participants}
            editingIncident={editingIncident}
            initialParticipantId={incidentInitialParticipantId}
            healthIncidentSharedEmailEnabled={logQuery.data?.healthIncidentSharedEmailEnabled === true}
          />

          <TickComposerDialog
            open={tickDialogOpen}
            onOpenChange={setTickDialogOpen}
            organisationId={organisationId}
            turnusId={turnusId}
            participants={participants}
            initialParticipantId={tickInitialParticipantId}
          />

          <CancelHealthLogDialog
            open={cancelTarget !== null}
            onOpenChange={(nextOpen) => {
              if (!nextOpen) {
                setCancelTarget(null);
              }
            }}
            kind={cancelTarget?.kind ?? 'incident'}
            sharedWithGuardians={cancelTarget?.kind === 'incident' && cancelTarget.entry.visibleToGuardians}
            isPending={cancelIncidentMutation.isPending || cancelTickMutation.isPending}
            errorText={cancelError}
            canRetry={cancelCanRetry}
            onConfirm={(reason) => void handleConfirmCancel(reason)}
          />
        </>
      ) : null}

      <ParticipantTickMapDialog
        open={mapDialog !== null}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) {
            setMapDialog(null);
          }
        }}
        organisationId={organisationId}
        turnusId={turnusId}
        participantId={mapDialog?.participantId ?? null}
        participantName={mapDialog?.participantName ?? ''}
        initialSide={mapDialog?.initialSide}
        canWrite={canWrite}
        canPrintDepartureSlip={
          mapDialog !== null && participants.some((item) => item.participantId === mapDialog.participantId)
        }
        onAddTick={canWrite ? (participantId) => openNewTick(participantId) : undefined}
        onCancelTick={canWrite ? (tick) => openCancelDialog({ kind: 'tick', entry: tick }) : undefined}
      />
    </div>
  );
}
