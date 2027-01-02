import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';

import type {
  CampPhoto,
  SaveRegistrationFormDraftBody,
  TurnusBody,
  UpdateCampBody,
  UpdateCampBrandingBody,
} from '@repo/schema/camps';
import type { CampEmailDraftBody, EmailType } from '@repo/schema/emails';

import { campListKeys } from '@/core/camp-list';
import { campsKeys } from '@/core/camps/api/camps.keys';
import { coreCampsService } from '@/core/camps/api/camps.service';
import { selectedTurnusKeys } from '@/core/selected-turnus';
import { setupProgressKeys } from '@/core/setup-progress';

export const useCampQuery = (organisationId: string, campId: string) =>
  useQuery({
    queryKey: campsKeys.detail(organisationId, campId),
    queryFn: ({ signal }) => coreCampsService.get(organisationId, campId, signal),
    enabled: organisationId !== '' && campId !== '',
  });

// The fallback shown follows the Organisation's branding, which another page changes, so it is refetched
// whenever the section opens.
export const useCampBrandingQuery = (organisationId: string, campId: string) =>
  useQuery({
    queryKey: campsKeys.branding(organisationId, campId),
    queryFn: ({ signal }) => coreCampsService.getBranding(organisationId, campId, signal),
    enabled: organisationId !== '' && campId !== '',
    refetchOnMount: 'always',
  });

export const useUpdateCampMutation = (organisationId: string, campId: string) => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (body: UpdateCampBody) => coreCampsService.update(organisationId, campId, body),
    onSuccess: async (camp) => {
      queryClient.setQueryData(campsKeys.detail(organisationId, campId), camp);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: campListKeys.camps(organisationId) }),
        // The header's Turnus switcher names each Turnus with its Camp.
        queryClient.invalidateQueries({ queryKey: selectedTurnusKeys.organisation(organisationId) }),
        queryClient.invalidateQueries({ queryKey: setupProgressKeys.organisation(organisationId) }),
        queryClient.invalidateQueries({ queryKey: campsKeys.preview(organisationId, campId) }),
        // Switching healthRecord on turns healthNote off in the registration form draft.
        queryClient.invalidateQueries({ queryKey: campsKeys.registrationForm(organisationId, campId) }),
        queryClient.invalidateQueries({ queryKey: campsKeys.healthForm(organisationId, campId) }),
      ]);
    },
  });
};

export const useCompleteSetupWizardMutation = (organisationId: string, campId: string) => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: () => coreCampsService.completeSetupWizard(organisationId, campId),
    onSuccess: async (camp) => {
      queryClient.setQueryData(campsKeys.detail(organisationId, campId), camp);
      await queryClient.invalidateQueries({ queryKey: setupProgressKeys.organisation(organisationId) });
    },
  });
};

export const useUpdateCampBrandingMutation = (organisationId: string, campId: string) => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (body: UpdateCampBrandingBody) => coreCampsService.updateBranding(organisationId, campId, body),
    onSuccess: async (branding) => {
      queryClient.setQueryData(campsKeys.branding(organisationId, campId), branding);
      await queryClient.invalidateQueries({ queryKey: campsKeys.preview(organisationId, campId) });
    },
  });
};

export const useCampPhotoQuery = (organisationId: string, campId: string) =>
  useQuery({
    queryKey: campsKeys.photo(organisationId, campId),
    queryFn: ({ signal }) => coreCampsService.getPhoto(organisationId, campId, signal),
    enabled: organisationId !== '' && campId !== '',
  });

// Every photo change answers with the photo as it now is; the preview shows it too.
function usePhotoMutation<Variables>(
  organisationId: string,
  campId: string,
  mutationFn: (variables: Variables) => Promise<CampPhoto>,
) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn,
    onSuccess: async (photo) => {
      queryClient.setQueryData(campsKeys.photo(organisationId, campId), photo);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: campsKeys.preview(organisationId, campId) }),
        queryClient.invalidateQueries({ queryKey: setupProgressKeys.organisation(organisationId) }),
      ]);
    },
  });
}

export const useSetCampPhotoMutation = (organisationId: string, campId: string) =>
  usePhotoMutation(organisationId, campId, (file: File) => coreCampsService.setPhoto(organisationId, campId, file));

export const useRemoveCampPhotoMutation = (organisationId: string, campId: string) =>
  usePhotoMutation<void>(organisationId, campId, () => coreCampsService.removePhoto(organisationId, campId));

// The Camp's Turnusy, the header's Turnus switcher, setup progress and preview.
export const invalidateCampTurnusy = (queryClient: QueryClient, organisationId: string, campId: string) =>
  Promise.all([
    queryClient.invalidateQueries({ queryKey: campListKeys.campTurnusy(organisationId, campId) }),
    queryClient.invalidateQueries({ queryKey: selectedTurnusKeys.organisation(organisationId) }),
    queryClient.invalidateQueries({ queryKey: setupProgressKeys.organisation(organisationId) }),
    queryClient.invalidateQueries({ queryKey: campsKeys.preview(organisationId, campId) }),
  ]);

// A Turnus is saved whole, new (no id) or existing; the Camp's list is refetched either way.
export const useSaveTurnusMutation = (organisationId: string, campId: string) => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ turnusId, body }: { turnusId: string | null; body: TurnusBody }) =>
      turnusId === null
        ? coreCampsService.createTurnus(organisationId, campId, body)
        : coreCampsService.updateTurnus(organisationId, turnusId, body),
    onSuccess: () => invalidateCampTurnusy(queryClient, organisationId, campId),
  });
};

// Its PDF links last five minutes, so it is fetched again before they run out.
const LINK_REFRESH_MS = 4 * 60 * 1000;

export const useRegistrationFormQuery = (organisationId: string, campId: string) =>
  useQuery({
    queryKey: campsKeys.registrationForm(organisationId, campId),
    queryFn: ({ signal }) => coreCampsService.getRegistrationForm(organisationId, campId, signal),
    enabled: organisationId !== '' && campId !== '',
    refetchInterval: LINK_REFRESH_MS,
  });

// Filled in from the Organisation's settings too, which another page changes, so it is refetched whenever
// the editor opens.
export const usePrivacyNoticeQuery = (organisationId: string, campId: string) =>
  useQuery({
    queryKey: campsKeys.privacyNotice(organisationId, campId),
    queryFn: ({ signal }) => coreCampsService.getPrivacyNotice(organisationId, campId, signal),
    enabled: organisationId !== '' && campId !== '',
    refetchOnMount: 'always',
  });

// Saves the draft, and publishes it when asked, so what is published is what the builder shows. A
// refused publish leaves the draft saved.
export const useSaveRegistrationFormMutation = (organisationId: string, campId: string) => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ draft, publish }: { draft: SaveRegistrationFormDraftBody; publish: boolean }) => {
      await coreCampsService.saveRegistrationFormDraft(organisationId, campId, draft);

      return publish ? coreCampsService.publishRegistrationForm(organisationId, campId) : null;
    },
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: campsKeys.detail(organisationId, campId) }),
        queryClient.invalidateQueries({ queryKey: campsKeys.registrationForm(organisationId, campId) }),
        queryClient.invalidateQueries({ queryKey: setupProgressKeys.organisation(organisationId) }),
      ]),
  });
};

export const useUploadDeclarationFileMutation = (organisationId: string, campId: string) =>
  useMutation({ mutationFn: (file: File) => coreCampsService.uploadDeclarationFile(organisationId, campId, file) });

export const useEmailTextsQuery = (organisationId: string, campId: string) =>
  useQuery({
    queryKey: campsKeys.emailTexts(organisationId, campId),
    queryFn: ({ signal }) => coreCampsService.listEmailTexts(organisationId, campId, signal),
    enabled: organisationId !== '' && campId !== '',
  });

export const usePreviewEmailTextMutation = (organisationId: string, campId: string, type: EmailType) =>
  useMutation({
    mutationFn: (body: CampEmailDraftBody) => coreCampsService.previewEmailText(organisationId, campId, type, body),
  });

export const useSendTestEmailMutation = (organisationId: string, campId: string, type: EmailType) =>
  useMutation({
    mutationFn: (body: CampEmailDraftBody) => coreCampsService.sendTestEmail(organisationId, campId, type, body),
  });

export const useCampPreviewQuery = (organisationId: string, campId: string, enabled = true) =>
  useQuery({
    queryKey: campsKeys.preview(organisationId, campId),
    queryFn: ({ signal }) => coreCampsService.preview(organisationId, campId, signal),
    enabled: enabled && organisationId !== '' && campId !== '',
  });
