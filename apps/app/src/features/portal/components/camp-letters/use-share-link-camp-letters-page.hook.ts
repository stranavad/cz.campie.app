import { useState } from 'react';

import type { WriterCampLetter } from '@repo/schema/camp-letters';

import {
  useCreateShareLinkCampLetterMutation,
  useDeleteShareLinkCampLetterMutation,
  useDeleteShareLinkCampLetterPhotoMutation,
  useShareLinkCampLettersQuery,
  useUpdateShareLinkCampLetterMutation,
  useUploadShareLinkCampLetterPhotoMutation,
} from '@/features/portal/api/portal.queries';
import { CampLetterPhotoUploadError } from '@/features/portal/components/camp-letters/camp-letter.helper';
import type { CampLetterDraftSubmit } from '@/features/portal/components/camp-letters/use-camp-letter-composer.hook';

export function useShareLinkCampLettersPage(token: string) {
  const query = useShareLinkCampLettersQuery(token);
  const createLetter = useCreateShareLinkCampLetterMutation(token);
  const updateLetter = useUpdateShareLinkCampLetterMutation(token);
  const deleteLetter = useDeleteShareLinkCampLetterMutation(token);
  const uploadPhoto = useUploadShareLinkCampLetterPhotoMutation(token);
  const deletePhoto = useDeleteShareLinkCampLetterPhotoMutation(token);

  const [editingLetter, setEditingLetter] = useState<WriterCampLetter | null>(null);
  const [lastWriterEmail, setLastWriterEmail] = useState('');
  // Derives `now` from the query's fetch timestamp so Turnus dates and 12:00 cutoff refresh on refocus.
  const now = new Date(query.dataUpdatedAt);

  const saveLetter = async (draft: CampLetterDraftSubmit) => {
    if (draft.writerEmail !== '') {
      setLastWriterEmail(draft.writerEmail);
    }

    const targetLetterId = editingLetter?.id ?? draft.createdLetterId;
    const saved =
      targetLetterId === null
        ? await createLetter.mutateAsync({
            targetDeliveryDate: draft.targetDeliveryDate,
            recipientTitle: draft.recipientTitle,
            body: draft.body,
            senderName: draft.senderName,
            writerEmail: draft.writerEmail,
          })
        : await updateLetter.mutateAsync({
            letterId: targetLetterId,
            body: {
              targetDeliveryDate: draft.targetDeliveryDate,
              recipientTitle: draft.recipientTitle,
              body: draft.body,
              senderName: draft.senderName,
              ...(draft.writerEmail === '' ? {} : { writerEmail: draft.writerEmail }),
            },
          });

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
    now,
    editingLetter,
    setEditingLetter,
    lastWriterEmail,
    saveLetter,
    removeLetter,
  };
}
