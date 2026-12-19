import { CheckCircle2Icon, RefreshCwIcon, XIcon } from 'lucide-react';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
  HEALTH_TICK_NOTE_MAX,
  TICK_REMOVAL_STATUSES,
  type ParticipantTickEntry,
  type TickRemovalStatus,
  type TickSide,
  type TurnusHealthRecordItem,
} from '@repo/schema/health';
import { instantFromPragueLocal, pragueLocalOf, pragueLocalSchema } from '@repo/schema/shared';

import { DateTimePicker } from '@/components/date-picker/date-time-picker';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Field, FieldLabel } from '@/components/ui/field';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { useCreateParticipantTickMutation, useTurnusHealthLogQuery } from '@/features/health/api/health.queries';
import { ClinicalSafetyHeader } from '@/features/health/components/log/clinical-safety-header';
import { ParticipantPicker } from '@/features/health/components/log/participant-picker';
import { TickBodyMap } from '@/features/health/components/log/tick-body-map';
import {
  healthLogFailureKeyOf,
  isTransientSaveError,
  nextTickSequenceNumber,
} from '@/features/health/helpers/health-log.helper';
import { cn, uuidv7 } from '@/lib/utils';

interface TickComposerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  organisationId: string;
  turnusId: string;
  participants: readonly TurnusHealthRecordItem[];
  initialParticipantId?: string | null;
  onSaved?: () => void;
}

// Fast mobile-friendly Tick composer: Participant picker + pinned clinical safety header, tap-to-place
// repositionable pin on the vector SVG body map, 1-tap removal chips, Prague DateTimePicker, optional note,
// and weak-signal retry resilience.
export function TickComposerDialog({
  open,
  onOpenChange,
  organisationId,
  turnusId,
  participants,
  initialParticipantId = null,
  onSaved,
}: TickComposerDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        {open ? (
          <TickComposerBody
            key={`tick-${initialParticipantId ?? 'none'}`}
            organisationId={organisationId}
            turnusId={turnusId}
            participants={participants}
            initialParticipantId={initialParticipantId}
            onClose={() => onOpenChange(false)}
            onSaved={onSaved}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

interface TickComposerBodyProps {
  organisationId: string;
  turnusId: string;
  participants: readonly TurnusHealthRecordItem[];
  initialParticipantId: string | null;
  onClose: () => void;
  onSaved?: () => void;
}

function TickComposerBody({
  organisationId,
  turnusId,
  participants,
  initialParticipantId,
  onClose,
  onSaved,
}: TickComposerBodyProps) {
  const { t } = useTranslation('health');
  const foundAtId = useId();
  const noteId = useId();

  const [draftId, setDraftId] = useState(() => uuidv7());
  const [participantId, setParticipantId] = useState<string | null>(initialParticipantId);
  const [placedPin, setPlacedPin] = useState<{ side: TickSide; xPct: number; yPct: number } | null>(null);
  const [removalStatus, setRemovalStatus] = useState<TickRemovalStatus>('removed_whole');
  const [foundAt, setFoundAt] = useState(() => pragueLocalOf(new Date()));
  const [note, setNote] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [alreadySavedTickNumber, setAlreadySavedTickNumber] = useState<number | null>(null);
  const [canRetry, setCanRetry] = useState(false);

  const participantLogQuery = useTurnusHealthLogQuery(
    organisationId,
    turnusId,
    { participantId: participantId ?? undefined, includeCancelled: true },
    participantId !== null,
  );
  const createTickMutation = useCreateParticipantTickMutation(organisationId, turnusId);

  const existingTicks: ParticipantTickEntry[] = (participantLogQuery.data?.entries ?? []).filter(
    (entry): entry is ParticipantTickEntry => entry.kind === 'tick',
  );
  const nextNumber = nextTickSequenceNumber(existingTicks);
  const selectedSummary =
    participantId === null ? null : (participants.find((item) => item.participantId === participantId) ?? null);

  function handleSelectParticipant(nextId: string | null) {
    setDraftId(uuidv7());
    setParticipantId(nextId);
    setPlacedPin(null);
    setValidationError(null);
    setSubmitError(null);
    setAlreadySavedTickNumber(null);
    setCanRetry(false);
  }

  function handlePlacePin(side: TickSide, xPct: number, yPct: number) {
    setPlacedPin({ side, xPct, yPct });
    setValidationError(null);
    setSubmitError(null);
    setCanRetry(false);
  }

  async function handleSubmit() {
    setValidationError(null);
    setSubmitError(null);
    setCanRetry(false);

    if (participantId === null) {
      setValidationError(t('log.tick.validation.participantRequired'));
      return;
    }

    if (placedPin === null) {
      setValidationError(t('log.tick.validation.pinRequired'));
      return;
    }

    if (!pragueLocalSchema.safeParse(foundAt).success) {
      setValidationError(t('log.tick.validation.foundAtInvalid'));
      return;
    }

    const trimmedNote = note.trim();
    const normalizedNote = trimmedNote === '' ? null : trimmedNote;
    const foundAtIso = instantFromPragueLocal(foundAt).toISOString();

    try {
      const saved = await createTickMutation.mutateAsync({
        id: draftId,
        participantId,
        side: placedPin.side,
        xPct: placedPin.xPct,
        yPct: placedPin.yPct,
        removalStatus,
        foundAt: foundAtIso,
        note: normalizedNote,
      });

      const savedMatchesSubmitted =
        saved.side === placedPin.side &&
        Math.abs(saved.xPct - placedPin.xPct) < 0.01 &&
        Math.abs(saved.yPct - placedPin.yPct) < 0.01 &&
        saved.removalStatus === removalStatus &&
        saved.note === normalizedNote &&
        new Date(saved.foundAt).getTime() === new Date(foundAtIso).getTime();

      if (!savedMatchesSubmitted) {
        setAlreadySavedTickNumber(saved.sequenceNumber);
        return;
      }

      onSaved?.();
      onClose();
    } catch (error) {
      setCanRetry(isTransientSaveError(error));
      setSubmitError(t(`log.failure.${healthLogFailureKeyOf(error)}`));
    }
  }

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        void handleSubmit();
      }}
    >
      <div className="flex flex-col gap-1">
        <DialogTitle>{t('log.tick.composerTitle')}</DialogTitle>
        <DialogDescription>{t('log.tick.composerHint')}</DialogDescription>
      </div>

      <div className="flex flex-col gap-2">
        <span className="text-sm font-semibold">{t('log.composer.participantLabel')}</span>
        <ParticipantPicker
          participants={participants}
          selectedId={participantId}
          disabled={createTickMutation.isPending}
          onSelect={handleSelectParticipant}
        />
      </div>

      {participantId === null ? null : (
        <>
          <div className="sticky -top-5 z-10 -mx-5 border-b border-border-subtle bg-card px-5 py-2 sm:-top-6 sm:-mx-6 sm:px-6">
            <ClinicalSafetyHeader
              organisationId={organisationId}
              participantId={participantId}
              summary={selectedSummary}
            />
          </div>

          <div className="flex flex-col gap-3 rounded-2xl border border-border bg-muted/20 p-3.5">
            {placedPin === null ? (
              <p className="text-sm font-medium text-muted-foreground">
                {t('log.tick.tapToPlace', { number: nextNumber })}
              </p>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-brand bg-brand-soft px-3 py-2 text-sm">
                <span className="flex items-center gap-2 font-semibold">
                  <CheckCircle2Icon aria-hidden="true" className="size-4 shrink-0 text-brand-text" />
                  <span>
                    {t('log.tick.pinPlacedConfirmation', {
                      number: nextNumber,
                      side: t(`log.tick.sides.${placedPin.side}`),
                    })}
                  </span>
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={createTickMutation.isPending}
                  onClick={() => setPlacedPin(null)}
                >
                  <XIcon aria-hidden="true" className="size-3.5" />
                  {t('log.tick.clearPin')}
                </Button>
              </div>
            )}

            {participantLogQuery.isPending ? (
              <Skeleton className="h-72 w-full rounded-2xl" />
            ) : (
              <TickBodyMap
                ticks={existingTicks}
                interactive={!createTickMutation.isPending}
                pendingPin={
                  placedPin === null
                    ? null
                    : {
                        side: placedPin.side,
                        xPct: placedPin.xPct,
                        yPct: placedPin.yPct,
                        sequenceNumber: nextNumber,
                      }
                }
                onPlacePin={handlePlacePin}
              />
            )}
          </div>

          <fieldset className="flex flex-col gap-2 border-0 p-0">
            <legend className="text-sm font-semibold">{t('log.tick.removalLabel')}</legend>
            <div className="flex flex-wrap gap-2">
              {TICK_REMOVAL_STATUSES.map((status) => {
                const active = removalStatus === status;

                return (
                  <button
                    key={status}
                    type="button"
                    aria-pressed={active}
                    disabled={createTickMutation.isPending}
                    onClick={() => setRemovalStatus(status)}
                    className={cn(
                      'inline-flex min-h-11 cursor-pointer items-center rounded-full border px-4 text-sm font-semibold transition-colors disabled:opacity-50',
                      active
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-control bg-card text-foreground hover:bg-muted',
                    )}
                  >
                    {t(`log.tick.removal.${status}`)}
                  </button>
                );
              })}
            </div>
          </fieldset>

          <Field>
            <FieldLabel htmlFor={foundAtId}>{t('log.tick.foundAtLabel')}</FieldLabel>
            <DateTimePicker
              id={foundAtId}
              value={foundAt}
              disabled={createTickMutation.isPending}
              onChange={setFoundAt}
            />
          </Field>

          <Field>
            <FieldLabel htmlFor={noteId}>{t('log.tick.noteLabel')}</FieldLabel>
            <Textarea
              id={noteId}
              rows={2}
              value={note}
              maxLength={HEALTH_TICK_NOTE_MAX}
              disabled={createTickMutation.isPending}
              placeholder={t('log.tick.notePlaceholder')}
              onChange={(event) => setNote(event.target.value)}
            />
          </Field>
        </>
      )}

      {validationError === null ? null : (
        <Alert variant="warning" role="alert">
          {validationError}
        </Alert>
      )}

      {alreadySavedTickNumber === null ? null : (
        <Alert variant="warning" role="alert">
          {t('log.tick.alreadySavedConflict', { number: alreadySavedTickNumber })}
        </Alert>
      )}

      {submitError === null ? null : (
        <Alert variant="danger" role="alert" className="flex flex-wrap items-center justify-between gap-3">
          <span>{submitError}</span>
          {canRetry ? (
            <Button type="submit" variant="outline" size="sm" disabled={createTickMutation.isPending}>
              <RefreshCwIcon aria-hidden="true" className="size-3.5" />
              {t('log.retry')}
            </Button>
          ) : null}
        </Alert>
      )}

      <div className="flex flex-wrap justify-end gap-2 border-t border-border-subtle pt-3">
        <Button type="button" variant="outline" disabled={createTickMutation.isPending} onClick={onClose}>
          {t('log.composer.cancel')}
        </Button>
        <Button
          type="submit"
          disabled={createTickMutation.isPending || participantId === null || alreadySavedTickNumber !== null}
        >
          {createTickMutation.isPending ? t('log.composer.saving') : canRetry ? t('log.retry') : t('log.tick.save')}
        </Button>
      </div>
    </form>
  );
}
