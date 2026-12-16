import { AlertTriangleIcon, CheckIcon, MessageSquareTextIcon, StickyNoteIcon, UsersIcon } from 'lucide-react';
import type { DragEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { friendLinkStatus, type OddilParticipant } from '@repo/schema/oddily';

import { Badge } from '@/components/ui/badge';
import { Select, type SelectOption } from '@/components/ui/select';
import { oddilIdToSelectValue, selectValueToOddilId, writeDragPayload } from '@/features/oddily/helpers/oddily.helper';
import { cn } from '@/lib/utils';

interface ParticipantCardProps {
  participant: OddilParticipant;
  participantById: ReadonlyMap<string, OddilParticipant>;
  isSibling: boolean;
  canWrite: boolean;
  enableDrag: boolean;
  isDragging: boolean;
  moveOptions: readonly SelectOption<string>[];
  onOpenDetail: (participant: OddilParticipant) => void;
  onMove: (participantId: string, oddilId: string | null) => void;
  onDragStart?: (participantId: string) => void;
  onDragEnd?: () => void;
}

export function ParticipantCard({
  participant,
  participantById,
  isSibling,
  canWrite,
  enableDrag,
  isDragging,
  moveOptions,
  onOpenDetail,
  onMove,
  onDragStart,
  onDragEnd,
}: ParticipantCardProps) {
  const { t } = useTranslation('oddily');
  const fullName = t('participantName', { first: participant.firstName, last: participant.lastName });
  const ageLabel = participant.ageOnStart === null ? t('card.ageMissing') : String(participant.ageOnStart);
  const genderAge =
    participant.gender === 'boy'
      ? t('card.boy', { age: ageLabel })
      : participant.gender === 'girl'
        ? t('card.girl', { age: ageLabel })
        : t('card.unknownGender', { age: ageLabel });
  const hasNote = participant.note.trim() !== '';
  const friends = participant.friendIds
    .map((friendId) => {
      const friend = participantById.get(friendId);

      if (friend === undefined) {
        return null;
      }

      return {
        id: friend.id,
        name: t('participantName', { first: friend.firstName, last: friend.lastName }),
        status: friendLinkStatus(participant.oddilId, friend.oddilId),
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null);

  const handleDragStart = (event: DragEvent<HTMLDivElement>) => {
    if (!enableDrag || !canWrite) {
      return;
    }

    writeDragPayload(event.dataTransfer, { kind: 'participant', participantId: participant.id });
    onDragStart?.(participant.id);
  };

  return (
    <div
      draggable={enableDrag && canWrite}
      onDragStart={handleDragStart}
      onDragEnd={onDragEnd}
      className={cn(
        'flex flex-col gap-2 rounded-2xl border border-border bg-background p-3 transition-[opacity,border-color,background-color]',
        enableDrag && canWrite && 'cursor-grab active:cursor-grabbing',
        isDragging && 'opacity-45',
      )}
    >
      <button
        type="button"
        aria-label={t('card.openDetail', { name: fullName })}
        onClick={() => onOpenDetail(participant)}
        className="flex w-full cursor-pointer flex-col gap-1.5 rounded-xl text-left outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        <div className="flex items-start justify-between gap-2">
          <span className="min-w-0 flex-1 text-[15px] leading-snug font-semibold text-foreground">{fullName}</span>
          <span className="inline-flex shrink-0 items-center gap-1.5 text-xs font-semibold text-muted-foreground tabular-nums">
            {hasNote ? <StickyNoteIcon aria-label={t('card.hasNote')} className="size-3.5 text-brand-text" /> : null}
            <span>{genderAge}</span>
          </span>
        </div>

        {isSibling || participant.hasDeclinedOrMissingConsent ? (
          <div className="flex flex-wrap items-center gap-1.5">
            {isSibling ? (
              <Badge variant="neutral" className="h-6 px-2 text-xs">
                <UsersIcon aria-hidden="true" className="size-3" />
                {t('card.sibling')}
              </Badge>
            ) : null}
            {participant.hasDeclinedOrMissingConsent ? (
              <Badge variant="warning" className="h-6 px-2 text-xs">
                <AlertTriangleIcon aria-hidden="true" className="size-3" />
                {t('card.consentWarning')}
              </Badge>
            ) : null}
          </div>
        ) : null}

        {participant.campFriend === null ? null : (
          <div
            className={cn(
              'flex items-start gap-1.5 rounded-xl bg-muted/70 px-2.5 py-1.5 text-xs leading-snug',
              participant.campFriendHandled
                ? 'text-subtle-foreground line-through opacity-65'
                : 'text-muted-foreground',
            )}
          >
            <MessageSquareTextIcon aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
            <span className="line-clamp-2 min-w-0 flex-1">
              {t('card.campFriendPreview', { text: participant.campFriend })}
            </span>
          </div>
        )}

        {friends.length === 0 ? null : (
          <div className="flex flex-wrap gap-1">
            {friends.map((friend) => (
              <span
                key={friend.id}
                title={t(friend.status === 'together' ? 'card.friendTogether' : 'card.friendApart', {
                  name: friend.name,
                })}
                className={cn(
                  'inline-flex max-w-full items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold',
                  friend.status === 'together'
                    ? 'bg-success text-success-foreground'
                    : 'bg-warning text-warning-foreground',
                )}
              >
                {friend.status === 'together' ? (
                  <CheckIcon aria-hidden="true" className="size-3 shrink-0" />
                ) : (
                  <AlertTriangleIcon aria-hidden="true" className="size-3 shrink-0" />
                )}
                <span className="truncate">{friend.name}</span>
              </span>
            ))}
          </div>
        )}
      </button>

      {canWrite ? (
        <div className="border-t border-border-subtle pt-2">
          <Select
            variant="chip"
            aria-label={t('card.moveLabel', { name: fullName })}
            value={oddilIdToSelectValue(participant.oddilId)}
            options={moveOptions}
            onValueChange={(nextValue) => {
              const targetOddilId = selectValueToOddilId(nextValue);

              if (targetOddilId !== participant.oddilId) {
                onMove(participant.id, targetOddilId);
              }
            }}
            className="w-full justify-between"
          />
        </div>
      ) : null}
    </div>
  );
}
