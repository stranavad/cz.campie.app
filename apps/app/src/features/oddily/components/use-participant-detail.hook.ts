import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { MAX_ODDIL_NOTE_LENGTH, type Oddil, type OddilParticipant } from '@repo/schema/oddily';

import {
  useAssignParticipantMutation,
  useSetParticipantFriendsMutation,
  useUpdateOddilNoteMutation,
} from '@/features/oddily/api/oddily.queries';
import {
  matchesParticipantSearch,
  oddilIdToSelectValue,
  readOddilErrorCode,
  selectValueToOddilId,
} from '@/features/oddily/helpers/oddily.helper';
import { toast } from '@/lib/toast';

interface UseParticipantDetailParams {
  organisationId: string;
  turnusId: string;
  participant: OddilParticipant;
  allParticipants: readonly OddilParticipant[];
  oddily: readonly Oddil[];
  onClose: () => void;
}

export function useParticipantDetail({
  organisationId,
  turnusId,
  participant,
  allParticipants,
  oddily,
  onClose,
}: UseParticipantDetailParams) {
  const { t } = useTranslation('oddily');
  const { t: tCommon } = useTranslation();
  const [friendIds, setFriendIds] = useState<string[]>(() => [...participant.friendIds]);
  const [friendSearch, setFriendSearch] = useState('');
  const [note, setNote] = useState(participant.note);
  const [moveTarget, setMoveTarget] = useState(() => oddilIdToSelectValue(participant.oddilId));
  const [includeFriends, setIncludeFriends] = useState(false);
  const [isMovingAction, setIsMovingAction] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const assignMutation = useAssignParticipantMutation(organisationId, turnusId);
  const friendsMutation = useSetParticipantFriendsMutation(organisationId, turnusId);
  const handledMutation = useUpdateOddilNoteMutation(organisationId, turnusId);
  const noteMutation = useUpdateOddilNoteMutation(organisationId, turnusId);

  const translateError = (error: unknown) => {
    const code = readOddilErrorCode(error);

    return code === null ? t('errors.unexpected') : t(`errors.${code}`);
  };

  const trimmedSearch = friendSearch.trim();
  const candidates =
    trimmedSearch === ''
      ? []
      : allParticipants
          .filter(
            (candidate) =>
              candidate.id !== participant.id &&
              !friendIds.includes(candidate.id) &&
              matchesParticipantSearch(candidate, trimmedSearch),
          )
          .slice(0, 8);

  const siblings = allParticipants.filter(
    (other) => other.id !== participant.id && other.registrationId === participant.registrationId,
  );

  const sortedInitialFriends = [...participant.friendIds].toSorted();
  const sortedCurrentFriends = [...friendIds].toSorted();
  const friendsChanged =
    sortedInitialFriends.length !== sortedCurrentFriends.length ||
    sortedInitialFriends.some((id, index) => id !== sortedCurrentFriends[index]);
  const noteChanged = note !== participant.note;
  const noteTooLong = note.length > MAX_ODDIL_NOTE_LENGTH;
  const hasUnsavedChanges = friendsChanged || noteChanged;

  const targetOddilId = selectValueToOddilId(moveTarget);
  const canMove = targetOddilId !== participant.oddilId || (includeFriends && friendIds.length > 0);

  const moveOptions = [
    { value: oddilIdToSelectValue(null), label: t('unassigned') },
    ...oddily.map((oddil) => ({ value: oddil.id, label: oddil.name })),
  ];

  const handleToggleCampFriendHandled = () => {
    setErrorMessage(null);
    handledMutation.mutate(
      {
        participantId: participant.id,
        body: { campFriendHandled: !participant.campFriendHandled },
      },
      {
        onSuccess: () => toast.success(tCommon('toast.saved'), { id: 'oddily' }),
        onError: (error) => {
          setErrorMessage(translateError(error));
        },
      },
    );
  };

  const handleAddFriend = (friendId: string) => {
    if (!friendIds.includes(friendId)) {
      setFriendIds([...friendIds, friendId]);
    }

    setFriendSearch('');
    setErrorMessage(null);
  };

  const handleRemoveFriend = (friendId: string) => {
    setFriendIds(friendIds.filter((id) => id !== friendId));
    setErrorMessage(null);
  };

  const handleMove = async () => {
    setErrorMessage(null);
    setIsMovingAction(true);

    try {
      // Persist pending friend edits first so "Přesunout i s kamarády" moves the edited list.
      if (friendsChanged && includeFriends) {
        await friendsMutation.mutateAsync({
          participantId: participant.id,
          body: { friendIds },
        });
      }

      await assignMutation.mutateAsync({
        participantId: participant.id,
        body: {
          oddilId: targetOddilId,
          includeFriends: includeFriends && friendIds.length > 0,
        },
      });
      toast.success(tCommon('toast.saved'), { id: 'oddily' });
    } catch (error) {
      setErrorMessage(translateError(error));
    } finally {
      setIsMovingAction(false);
    }
  };

  const handleSave = async () => {
    if (noteTooLong) {
      return;
    }

    setErrorMessage(null);

    try {
      if (friendsChanged) {
        await friendsMutation.mutateAsync({
          participantId: participant.id,
          body: { friendIds },
        });
      }

      if (noteChanged) {
        await noteMutation.mutateAsync({
          participantId: participant.id,
          body: { note },
        });
      }

      toast.success(tCommon('toast.saved'), { id: 'oddily' });
      onClose();
    } catch (error) {
      setErrorMessage(translateError(error));
    }
  };

  return {
    friendIds,
    friendSearch,
    setFriendSearch,
    candidates,
    siblings,
    note,
    setNote,
    noteTooLong,
    moveTarget,
    setMoveTarget,
    includeFriends,
    setIncludeFriends,
    moveOptions,
    canMove,
    hasUnsavedChanges,
    errorMessage,
    isMoving: isMovingAction || assignMutation.isPending,
    isTogglingHandled: handledMutation.isPending,
    isSaving: !isMovingAction && (friendsMutation.isPending || noteMutation.isPending),
    handleToggleCampFriendHandled,
    handleAddFriend,
    handleRemoveFriend,
    handleMove,
    handleSave,
  };
}
