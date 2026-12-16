import { useState } from 'react';
import { z } from 'zod';

import { accentColourSchema, DEFAULT_ACCENT_COLOUR } from '@repo/schema/organisations';

import { useAccountQuery } from '@/core/account';
import {
  useCampBrandingQuery,
  useCampPhotoQuery,
  useCampQuery,
  useRemoveCampPhotoMutation,
  useSetCampPhotoMutation,
  useUpdateCampBrandingMutation,
  useUpdateCampMutation,
} from '@/core/camps';

const emailSchema = z.email();

function parseNotificationEmails(raw: string): string[] | null {
  const entries = raw
    .split(/[\s,;]+/)
    .map((item) => item.trim().toLowerCase())
    .filter((item) => item !== '');

  if (entries.length === 0) {
    return null;
  }

  const valid = entries.every((entry) => emailSchema.safeParse(entry).success);

  return valid ? [...new Set(entries)] : null;
}

export function useStepCampDetails(organisationId: string, campId: string, onNext: () => void) {
  const account = useAccountQuery();
  const camp = useCampQuery(organisationId, campId);
  const branding = useCampBrandingQuery(organisationId, campId);
  const photo = useCampPhotoQuery(organisationId, campId);
  const updateCamp = useUpdateCampMutation(organisationId, campId);
  const updateBranding = useUpdateCampBrandingMutation(organisationId, campId);
  const setPhoto = useSetCampPhotoMutation(organisationId, campId);
  const removePhoto = useRemoveCampPhotoMutation(organisationId, campId);

  const [descriptionDraft, setDescriptionDraft] = useState<string | null>(null);
  const [accentDraft, setAccentDraft] = useState<string | null>(null);
  const [notifyDraft, setNotifyDraft] = useState<boolean | null>(null);
  const [emailsDraft, setEmailsDraft] = useState<string | null>(null);
  const [emailError, setEmailError] = useState(false);
  const [photoFailed, setPhotoFailed] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);

  const savedEmails = camp.data?.notificationEmails ?? [];
  const ownerEmail = account.data?.email ?? '';

  const description = descriptionDraft ?? camp.data?.description ?? '';
  const effectiveAccent = branding.data?.effective.accentColour ?? DEFAULT_ACCENT_COLOUR;
  const accentColour = accentDraft ?? effectiveAccent;
  // Pre-checked for fresh Camps (no description and no notification emails yet) to prevent silent
  // zero-notification setups; if details were saved with notifications off, keep the toggle off on return.
  const hasSavedDetailsWithoutNotifications =
    camp.data !== undefined && camp.data.description !== null && savedEmails.length === 0;
  const notifyEnabled = notifyDraft ?? !hasSavedDetailsWithoutNotifications;
  const notificationInput = emailsDraft ?? (savedEmails.length > 0 ? savedEmails.join(', ') : ownerEmail);

  const uploadPhoto = async (file: File) => {
    setPhotoFailed(false);

    try {
      await setPhoto.mutateAsync(file);
    } catch {
      setPhotoFailed(true);
    }
  };

  const deletePhoto = async () => {
    setPhotoFailed(false);

    try {
      await removePhoto.mutateAsync();
    } catch {
      setPhotoFailed(true);
    }
  };

  const submit = async () => {
    setEmailError(false);
    setSaveFailed(false);

    let notificationEmails: string[] = [];

    if (notifyEnabled) {
      const parsed = parseNotificationEmails(notificationInput);

      if (parsed === null) {
        setEmailError(true);

        return;
      }

      notificationEmails = parsed;
    }

    const nextAccent = accentColourSchema.safeParse(accentColour).success ? accentColour : null;
    const accentChanged = nextAccent !== null && nextAccent !== branding.data?.effective.accentColour;

    try {
      await updateCamp.mutateAsync({
        description: description.trim() === '' ? null : description.trim(),
        notificationEmails,
      });

      if (accentChanged) {
        await updateBranding.mutateAsync({ accentColour: nextAccent });
      }

      onNext();
    } catch {
      setSaveFailed(true);
    }
  };

  return {
    isLoading: camp.isPending || branding.isPending || photo.isPending,
    campName: camp.data?.name ?? '',
    description,
    setDescription: setDescriptionDraft,
    accentColour,
    effectiveAccent,
    setAccentColour: setAccentDraft,
    photoUrl: photo.data?.photo?.url ?? null,
    isPhotoBusy: setPhoto.isPending || removePhoto.isPending,
    photoFailed,
    uploadPhoto,
    deletePhoto,
    notifyEnabled,
    setNotifyEnabled: (checked: boolean) => {
      setNotifyDraft(checked);
      setEmailError(false);
    },
    notificationInput,
    setNotificationInput: (value: string) => {
      setEmailsDraft(value);
      setEmailError(false);
    },
    emailError,
    saveFailed,
    isSaving: updateCamp.isPending || updateBranding.isPending,
    submit,
  };
}
