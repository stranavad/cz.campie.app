import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
  useCancelShareLinkCampLetterMutation,
  useCreateCampLetterShareLinkMutation,
  useRevokeCampLetterShareLinkMutation,
} from '@/features/portal/api/portal.queries';
import {
  campLetterFailureKey,
  type CampLetterFailureKey,
} from '@/features/portal/components/camp-letters/camp-letter.helper';

export function useCampLetterShareLinks(registrationId: string, participantId: string) {
  const { t } = useTranslation('portal');
  const createLink = useCreateCampLetterShareLinkMutation(registrationId);
  const revokeLink = useRevokeCampLetterShareLinkMutation(registrationId);
  const cancelPending = useCancelShareLinkCampLetterMutation(registrationId);

  const [createdUrl, setCreatedUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [confirmingRevokeId, setConfirmingRevokeId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorKey, setErrorKey] = useState<CampLetterFailureKey | null>(null);

  const generate = async () => {
    setErrorKey(null);
    setFeedback(null);
    setCopied(false);

    try {
      const created = await createLink.mutateAsync(participantId);
      setCreatedUrl(`${window.location.origin}/posta/${created.token}`);
    } catch (error) {
      setErrorKey(campLetterFailureKey(error));
    }
  };

  const copyUrl = async () => {
    if (createdUrl === null) {
      return;
    }

    try {
      await navigator.clipboard.writeText(createdUrl);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  const revoke = async (shareLinkId: string) => {
    if (confirmingRevokeId !== shareLinkId) {
      setConfirmingRevokeId(shareLinkId);
      return;
    }

    setErrorKey(null);
    setFeedback(null);

    try {
      const result = await revokeLink.mutateAsync({ participantId, shareLinkId });
      setConfirmingRevokeId(null);
      setCreatedUrl(null);
      setFeedback(
        result.deletedPendingLetters > 0
          ? t('campLetters.shareLinks.revokedWithDeleted', { count: result.deletedPendingLetters })
          : t('campLetters.shareLinks.revoked'),
      );
    } catch (error) {
      setErrorKey(campLetterFailureKey(error));
    }
  };

  const cancelPendingLetter = async (letterId: string) => {
    setErrorKey(null);
    setFeedback(null);

    try {
      await cancelPending.mutateAsync({ participantId, letterId });
      setFeedback(t('campLetters.shareLinks.cancelledPendingLetter'));
    } catch (error) {
      setErrorKey(campLetterFailureKey(error));
    }
  };

  return {
    createdUrl,
    copied,
    confirmingRevokeId,
    feedback,
    errorKey,
    isCreating: createLink.isPending,
    isRevoking: revokeLink.isPending,
    isCancellingPending: cancelPending.isPending,
    generate,
    copyUrl,
    revoke,
    cancelPendingLetter,
  };
}
