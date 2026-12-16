import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
  isAfterSameDayPrintCutoff,
  portalCampLetterBodySchema,
  shareLinkCampLetterBodySchema,
  turnusDeliveryDatesOf,
  updateShareLinkCampLetterBodySchema,
  type WriterCampLetter,
} from '@repo/schema/camp-letters';
import { pragueDateOf } from '@repo/schema/shared';

import {
  campLetterFailureKey,
  campLetterFieldFailureKey,
  CampLetterPhotoUploadError,
  formatCzechWeekdayDate,
  prepareCampLetterPhoto,
  type CampLetterFailureKey,
} from '@/features/portal/components/camp-letters/camp-letter.helper';

export interface CampLetterDraftSubmit {
  readonly createdLetterId: string | null;
  readonly targetDeliveryDate: string;
  readonly recipientTitle: string;
  readonly body: string;
  readonly senderName: string;
  readonly writerEmail: string;
  readonly pendingPhoto: File | null;
  readonly removeExistingPhoto: boolean;
}

interface UseCampLetterComposerOptions {
  readonly turnus: { readonly startDate: string; readonly endDate: string };
  readonly takenDates: readonly string[];
  readonly now: Date;
  readonly editingLetter: WriterCampLetter | null;
  readonly requireRelativeIdentity: boolean;
  readonly defaultWriterEmail?: string;
  readonly onSubmit: (draft: CampLetterDraftSubmit) => Promise<void>;
}

export function useCampLetterComposer({
  turnus,
  takenDates,
  now,
  editingLetter,
  requireRelativeIdentity,
  defaultWriterEmail = '',
  onSubmit,
}: UseCampLetterComposerOptions) {
  const { t } = useTranslation('portal');
  const today = pragueDateOf(now);
  const allDates = turnusDeliveryDatesOf(turnus).filter((date) => date >= today);
  const takenSet = new Set(takenDates);
  // If creating a letter succeeded on the server but uploading its photo failed, keep its id/date so a
  // retry updates that saved letter instead of colliding on the daily limit.
  const [recoveredLetter, setRecoveredLetter] = useState<WriterCampLetter | null>(null);
  const activeLetter = editingLetter ?? recoveredLetter;
  const isEditing = activeLetter !== null;
  const editingDate = activeLetter?.targetDeliveryDate ?? null;

  const dateOptions = allDates.map((date) => {
    const labelDate = formatCzechWeekdayDate(date);
    const isTaken = takenSet.has(date) && date !== editingDate;

    return {
      value: date,
      label: isTaken ? t('campLetters.composer.dateTaken', { date: labelDate }) : labelDate,
      disabled: isTaken,
    };
  });

  const firstAvailableDate = dateOptions.find((option) => !option.disabled)?.value ?? '';

  const [targetDeliveryDate, setTargetDeliveryDate] = useState(editingLetter?.targetDeliveryDate ?? firstAvailableDate);
  const [recipientTitle, setRecipientTitle] = useState(editingLetter?.recipientTitle ?? '');
  const [body, setBody] = useState(editingLetter?.body ?? '');
  const [senderName, setSenderName] = useState(editingLetter?.senderName ?? '');
  const [writerEmail, setWriterEmail] = useState(defaultWriterEmail);
  const [pendingPhoto, setPendingPhoto] = useState<File | null>(null);
  const [localPhotoUrl, setLocalPhotoUrl] = useState<string | null>(null);
  const localPhotoUrlRef = useRef<string | null>(null);
  const [removeExistingPhoto, setRemoveExistingPhoto] = useState(false);
  const [isCompressingPhoto, setIsCompressingPhoto] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorKey, setErrorKey] = useState<CampLetterFailureKey | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Revoke any active object URL when the composer unmounts.
  useEffect(
    () => () => {
      if (localPhotoUrlRef.current !== null) {
        URL.revokeObjectURL(localPhotoUrlRef.current);
      }
    },
    [],
  );

  const replaceLocalPhotoUrl = (nextUrl: string | null) => {
    if (localPhotoUrlRef.current !== null) {
      URL.revokeObjectURL(localPhotoUrlRef.current);
    }

    localPhotoUrlRef.current = nextUrl;
    setLocalPhotoUrl(nextUrl);
  };

  // If the previously selected date became taken after a refetch, fall back to the first available date.
  const effectiveTargetDate =
    targetDeliveryDate !== '' && dateOptions.some((option) => option.value === targetDeliveryDate && !option.disabled)
      ? targetDeliveryDate
      : firstAvailableDate;

  const existingPhotoUrl = removeExistingPhoto ? null : (activeLetter?.photo?.url ?? null);
  const photoPreviewUrl = localPhotoUrl ?? existingPhotoUrl;
  const hasPhoto = photoPreviewUrl !== null;
  const showSameDayHint = effectiveTargetDate !== '' && isAfterSameDayPrintCutoff(effectiveTargetDate, now);
  const noAvailableDates = dateOptions.every((option) => option.disabled);
  const writerEmailRequired = requireRelativeIdentity && !isEditing;

  const pickPhoto = async (file: File) => {
    setErrorKey(null);
    setIsCompressingPhoto(true);

    try {
      const prepared = await prepareCampLetterPhoto(file);

      if (prepared === null) {
        setErrorKey('file_too_large');
        return;
      }

      setPendingPhoto(prepared);
      replaceLocalPhotoUrl(URL.createObjectURL(prepared));
      setRemoveExistingPhoto(false);
    } finally {
      setIsCompressingPhoto(false);
    }
  };

  const clearPhoto = () => {
    setPendingPhoto(null);
    replaceLocalPhotoUrl(null);
    if (activeLetter?.photo !== null && activeLetter !== null) {
      setRemoveExistingPhoto(true);
    }
  };

  const submit = async () => {
    setErrorKey(null);
    setSuccessMessage(null);

    const parsed = requireRelativeIdentity
      ? (isEditing ? updateShareLinkCampLetterBodySchema : shareLinkCampLetterBodySchema).safeParse({
          targetDeliveryDate: effectiveTargetDate,
          recipientTitle,
          body,
          senderName,
          writerEmail: writerEmail.trim(),
        })
      : portalCampLetterBodySchema.safeParse({
          targetDeliveryDate: effectiveTargetDate,
          recipientTitle,
          body,
          senderName: senderName.trim() === '' ? null : senderName,
        });

    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      setErrorKey(campLetterFieldFailureKey(issue?.path[0], issue?.message));

      return;
    }

    setIsSubmitting(true);

    try {
      await onSubmit({
        createdLetterId: recoveredLetter?.id ?? null,
        targetDeliveryDate: effectiveTargetDate,
        recipientTitle,
        body,
        senderName,
        writerEmail: writerEmail.trim(),
        pendingPhoto,
        removeExistingPhoto,
      });

      setRecoveredLetter(null);

      if (editingLetter === null) {
        setRecipientTitle('');
        setBody('');
        setPendingPhoto(null);
        replaceLocalPhotoUrl(null);
        setRemoveExistingPhoto(false);
        setSuccessMessage(t('campLetters.composer.saved'));
      } else {
        setSuccessMessage(t('campLetters.composer.updated'));
      }
    } catch (error) {
      if (error instanceof CampLetterPhotoUploadError) {
        setRecoveredLetter(error.savedLetter);
      }

      setErrorKey(campLetterFailureKey(error));
    } finally {
      setIsSubmitting(false);
    }
  };

  return {
    dateOptions,
    targetDeliveryDate: effectiveTargetDate,
    setTargetDeliveryDate,
    recipientTitle,
    setRecipientTitle,
    body,
    setBody,
    senderName,
    setSenderName,
    writerEmail,
    setWriterEmail,
    writerEmailRequired,
    isEditing,
    photoPreviewUrl,
    hasPhoto,
    isCompressingPhoto,
    isSubmitting,
    errorKey,
    successMessage,
    showSameDayHint,
    noAvailableDates,
    pickPhoto,
    clearPhoto,
    submit,
  };
}
