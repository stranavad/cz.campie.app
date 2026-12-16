import { AlertTriangleIcon, CheckIcon, UserPlusIcon, UsersIcon, XIcon } from 'lucide-react';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import { friendLinkStatus, MAX_ODDIL_NOTE_LENGTH, type Oddil, type OddilParticipant } from '@repo/schema/oddily';

import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { useParticipantDetail } from '@/features/oddily/components/use-participant-detail.hook';
import { cn } from '@/lib/utils';

interface ParticipantDetailDialogProps {
  organisationId: string;
  turnusId: string;
  participant: OddilParticipant;
  allParticipants: readonly OddilParticipant[];
  participantById: ReadonlyMap<string, OddilParticipant>;
  oddily: readonly Oddil[];
  oddilById: ReadonlyMap<string, Oddil>;
  canWrite: boolean;
  onClose: () => void;
}

export function ParticipantDetailDialog({
  organisationId,
  turnusId,
  participant,
  allParticipants,
  participantById,
  oddily,
  oddilById,
  canWrite,
  onClose,
}: ParticipantDetailDialogProps) {
  const { t } = useTranslation('oddily');
  const moveSelectId = useId();
  const includeFriendsId = useId();
  const friendSearchId = useId();
  const noteId = useId();
  const state = useParticipantDetail({
    organisationId,
    turnusId,
    participant,
    allParticipants,
    oddily,
    onClose,
  });

  const fullName = t('participantName', { first: participant.firstName, last: participant.lastName });
  const genderLabel =
    participant.gender === 'boy'
      ? t('detail.genderBoy')
      : participant.gender === 'girl'
        ? t('detail.genderGirl')
        : t('detail.genderUnknown');
  const ageLabel =
    participant.ageOnStart === null ? t('detail.ageUnknown') : t('detail.age', { count: participant.ageOnStart });
  const currentOddilName =
    participant.oddilId === null ? t('unassigned') : (oddilById.get(participant.oddilId)?.name ?? t('unassigned'));

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) {
          onClose();
        }
      }}
    >
      <DialogContent className="max-w-lg">
        <div className="flex flex-col gap-2">
          <DialogTitle>{fullName}</DialogTitle>
          <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <span>{t('detail.meta', { gender: genderLabel, age: ageLabel })}</span>
            <Badge variant={participant.oddilId === null ? 'neutral' : 'brand'}>
              {t('detail.currentOddil', { name: currentOddilName })}
            </Badge>
            {participant.hasDeclinedOrMissingConsent ? (
              <Badge variant="warning">
                <AlertTriangleIcon aria-hidden="true" />
                {t('card.consentWarning')}
              </Badge>
            ) : null}
          </div>
          {state.siblings.length === 0 ? null : (
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <UsersIcon aria-hidden="true" className="size-3.5 shrink-0" />
              <span>
                {t('detail.siblings', {
                  names: state.siblings
                    .map((sibling) => t('participantName', { first: sibling.firstName, last: sibling.lastName }))
                    .join(', '),
                })}
              </span>
            </p>
          )}
        </div>

        {participant.campFriend === null ? null : (
          <div className="flex flex-col gap-2 rounded-2xl border border-border-subtle bg-muted/60 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-muted-foreground">{t('detail.campFriendTitle')}</span>
              {canWrite ? (
                <Button
                  type="button"
                  size="sm"
                  variant={participant.campFriendHandled ? 'outline' : 'default'}
                  disabled={state.isTogglingHandled}
                  onClick={state.handleToggleCampFriendHandled}
                >
                  <CheckIcon aria-hidden="true" className="size-3.5" />
                  {t(participant.campFriendHandled ? 'detail.campFriendMarkUnhandled' : 'detail.campFriendMarkHandled')}
                </Button>
              ) : participant.campFriendHandled ? (
                <Badge variant="success">
                  <CheckIcon aria-hidden="true" />
                  {t('detail.campFriendHandledBadge')}
                </Badge>
              ) : null}
            </div>
            <p
              className={cn(
                'text-sm whitespace-pre-wrap',
                participant.campFriendHandled ? 'text-muted-foreground line-through' : 'text-foreground',
              )}
            >
              {participant.campFriend}
            </p>
          </div>
        )}

        {canWrite ? (
          <div className="flex flex-col gap-3 rounded-2xl border border-border-subtle bg-muted/40 p-3.5">
            <Field>
              <FieldLabel htmlFor={moveSelectId}>{t('detail.moveTitle')}</FieldLabel>
              <div className="flex flex-wrap items-center gap-2">
                <Select
                  id={moveSelectId}
                  aria-label={t('detail.moveTargetLabel')}
                  value={state.moveTarget}
                  options={state.moveOptions}
                  onValueChange={state.setMoveTarget}
                  className="min-w-0 flex-1"
                />
                <Button
                  type="button"
                  disabled={!state.canMove || state.isMoving}
                  onClick={() => void state.handleMove()}
                >
                  {state.isMoving ? t('detail.moving') : t('detail.moveButton')}
                </Button>
              </div>
            </Field>
            {state.friendIds.length === 0 ? null : (
              <label htmlFor={includeFriendsId} className="flex cursor-pointer items-center gap-2.5 text-sm">
                <Checkbox
                  id={includeFriendsId}
                  checked={state.includeFriends}
                  onCheckedChange={(checked) => state.setIncludeFriends(checked)}
                />
                <span>{t('detail.includeFriends', { count: state.friendIds.length })}</span>
              </label>
            )}
          </div>
        ) : null}

        <div className="flex flex-col gap-2.5">
          <span className="text-sm font-semibold text-foreground">{t('detail.friendsTitle')}</span>
          {state.friendIds.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t('detail.friendsEmpty')}</p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {state.friendIds.map((friendId) => {
                const friend = participantById.get(friendId);

                if (friend === undefined) {
                  return null;
                }

                const friendName = t('participantName', { first: friend.firstName, last: friend.lastName });
                const together = friendLinkStatus(participant.oddilId, friend.oddilId) === 'together';

                return (
                  <Badge key={friendId} variant={together ? 'success' : 'warning'} className="gap-1.5 pr-1.5">
                    {together ? (
                      <CheckIcon aria-hidden="true" className="size-3.5" />
                    ) : (
                      <AlertTriangleIcon aria-hidden="true" className="size-3.5" />
                    )}
                    <span>{friendName}</span>
                    {canWrite ? (
                      <button
                        type="button"
                        aria-label={t('detail.removeFriend', { name: friendName })}
                        onClick={() => state.handleRemoveFriend(friendId)}
                        className="flex size-5 cursor-pointer items-center justify-center rounded-full transition-colors hover:bg-foreground/10"
                      >
                        <XIcon aria-hidden="true" className="size-3" />
                      </button>
                    ) : null}
                  </Badge>
                );
              })}
            </div>
          )}

          {canWrite ? (
            <Field>
              <FieldLabel htmlFor={friendSearchId} className="sr-only">
                {t('detail.friendsSearchLabel')}
              </FieldLabel>
              <Input
                id={friendSearchId}
                value={state.friendSearch}
                placeholder={t('detail.friendsSearchPlaceholder')}
                onChange={(event) => state.setFriendSearch(event.target.value)}
              />
              {state.friendSearch.trim() === '' ? null : state.candidates.length === 0 ? (
                <p className="text-xs text-muted-foreground">{t('detail.friendsNoResults')}</p>
              ) : (
                <div className="flex flex-col divide-y divide-border-subtle overflow-hidden rounded-2xl border border-border bg-card">
                  {state.candidates.map((candidate) => {
                    const candidateName = t('participantName', {
                      first: candidate.firstName,
                      last: candidate.lastName,
                    });
                    const candidateOddil =
                      candidate.oddilId === null
                        ? t('unassigned')
                        : (oddilById.get(candidate.oddilId)?.name ?? t('unassigned'));
                    const candidateAge =
                      candidate.ageOnStart === null
                        ? t('detail.ageUnknown')
                        : t('detail.age', { count: candidate.ageOnStart });

                    return (
                      <button
                        key={candidate.id}
                        type="button"
                        onClick={() => state.handleAddFriend(candidate.id)}
                        className="flex min-h-11 w-full cursor-pointer items-center justify-between gap-2 px-3 py-2 text-left text-sm transition-colors hover:bg-muted"
                      >
                        <span className="flex min-w-0 items-center gap-2 font-medium text-foreground">
                          <UserPlusIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                          <span className="truncate">{candidateName}</span>
                        </span>
                        <span className="shrink-0 text-xs text-muted-foreground">
                          {t('detail.candidateMeta', { oddil: candidateOddil, age: candidateAge })}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </Field>
          ) : null}
        </div>

        <Field>
          <FieldLabel htmlFor={noteId}>{t('detail.noteTitle')}</FieldLabel>
          {canWrite ? (
            <>
              <Textarea
                id={noteId}
                rows={3}
                maxLength={MAX_ODDIL_NOTE_LENGTH}
                value={state.note}
                placeholder={t('detail.notePlaceholder')}
                aria-invalid={state.noteTooLong}
                onChange={(event) => state.setNote(event.target.value)}
              />
              {state.noteTooLong ? (
                <FieldError>{t('detail.noteTooLong', { max: MAX_ODDIL_NOTE_LENGTH })}</FieldError>
              ) : null}
            </>
          ) : (
            <p className="rounded-2xl border border-border-subtle bg-muted/50 px-3.5 py-2.5 text-sm whitespace-pre-wrap text-foreground">
              {participant.note.trim() === '' ? t('detail.noteEmpty') : participant.note}
            </p>
          )}
        </Field>

        {state.errorMessage === null ? null : (
          <Alert variant="danger" role="alert">
            {state.errorMessage}
          </Alert>
        )}

        <div className="flex flex-wrap justify-end gap-2 pt-1">
          <Button type="button" variant="outline" onClick={onClose}>
            {t('detail.close')}
          </Button>
          {canWrite ? (
            <Button
              type="button"
              disabled={!state.hasUnsavedChanges || state.noteTooLong || state.isSaving}
              onClick={() => void state.handleSave()}
            >
              {state.isSaving ? t('detail.saving') : t('detail.save')}
            </Button>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
