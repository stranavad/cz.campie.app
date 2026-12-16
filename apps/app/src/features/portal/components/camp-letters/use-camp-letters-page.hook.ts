import { useNavigate } from '@tanstack/react-router';
import { useState } from 'react';

import type { WriterCampLetter } from '@repo/schema/camp-letters';

import {
  useCreatePortalCampLetterMutation,
  useDeletePortalCampLetterMutation,
  useDeletePortalCampLetterPhotoMutation,
  usePortalCampLettersQuery,
  useUpdatePortalCampLetterMutation,
  useUploadPortalCampLetterPhotoMutation,
} from '@/features/portal/api/portal.queries';
import { CampLetterPhotoUploadError } from '@/features/portal/components/camp-letters/camp-letter.helper';
import type { CampLetterDraftSubmit } from '@/features/portal/components/camp-letters/use-camp-letter-composer.hook';
import { selectedParticipantOf } from '@/features/portal/components/shared/selected-participant.helper';

export function useCampLettersPage(registrationId: string, requestedParticipantId?: string) {
  const navigate = useNavigate();
  const query = usePortalCampLettersQuery(registrationId);
  const createLetter = useCreatePortalCampLetterMutation(registrationId);
  const updateLetter = useUpdatePortalCampLetterMutation(registrationId);
  const deleteLetter = useDeletePortalCampLetterMutation(registrationId);
  const uploadPhoto = useUploadPortalCampLetterPhotoMutation(registrationId);
  const deletePhoto = useDeletePortalCampLetterPhotoMutation(registrationId);

  const [editingLetter, setEditingLetter] = useState<WriterCampLetter | null>(null);

  const participants = query.data?.participants ?? [];
  const selected = selectedParticipantOf(participants, requestedParticipantId);
  const switchParticipants = participants.map(({ id, firstName, lastName }) => ({ id, firstName, lastName }));
  // Derives `now` from the query's fetch timestamp so Turnus dates and 12:00 cutoff refresh on refocus.
  const now = new Date(query.dataUpdatedAt);

  const selectParticipant = (participantId: string) => {
    setEditingLetter(null);
    void navigate({
      to: '/organisation/portal/$registrationId/posta',
      params: { registrationId },
      search: { dite: participantId },
      replace: true,
    });
  };

  const saveLetter = async (draft: CampLetterDraftSubmit) => {
    if (selected === undefined) {
      return;
    }

    const body = {
      targetDeliveryDate: draft.targetDeliveryDate,
      recipientTitle: draft.recipientTitle,
      body: draft.body,
      senderName: draft.senderName.trim() === '' ? null : draft.senderName,
    };

    const targetLetterId = editingLetter?.id ?? draft.createdLetterId;
    const saved =
      targetLetterId === null
        ? await createLetter.mutateAsync({ participantId: selected.id, body })
        : await updateLetter.mutateAsync({ letterId: targetLetterId, body });

    if (draft.pendingPhoto !== null) {
      try {
        await uploadPhoto.mutateAsync({ letterId: saved.id, file: draft.pendingPhoto });
      } catch (error) {
        throw new CampLetterPhotoUploadError(saved, error);
      }
    } else if (draft.removeExistingPhoto && saved.photo !== null) {
      await deletePhoto.mutateAsync(saved.id);
    }

    setEditingLetter(null);
  };

  const removeLetter = async (letterId: string) => {
    await deleteLetter.mutateAsync(letterId);

    if (editingLetter?.id === letterId) {
      setEditingLetter(null);
    }
  };

  return {
    query,
    selected,
    switchParticipants,
    now,
    editingLetter,
    setEditingLetter,
    selectParticipant,
    saveLetter,
    removeLetter,
  };
}
