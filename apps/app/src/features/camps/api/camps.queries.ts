import { skipToken, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type {
  CampBranding,
  CreateCampBody,
  CreateDiscountCodeBody,
  RunTurnusCleanupBody,
  UpdateDiscountCodeBody,
} from '@repo/schema/camps';
import type { ConsentContent } from '@repo/schema/consents';
import type { DocumentTypeBody } from '@repo/schema/documents';
import type { CampEmailTextBody, EmailType } from '@repo/schema/emails';
import type { SaveHealthFormDraftBody } from '@repo/schema/health';

import { campListKeys } from '@/core/camp-list';
import { campsKeys, invalidateCampTurnusy } from '@/core/camps';
import { setupProgressKeys } from '@/core/setup-progress';
import { campsService } from '@/features/camps/api/camps.service';

export {
  useCampBrandingQuery,
  useCampPhotoQuery,
  useCampPreviewQuery,
  useCampQuery,
  useEmailTextsQuery,
  usePreviewEmailTextMutation,
  useRegistrationFormQuery,
  useRemoveCampPhotoMutation,
  useSaveRegistrationFormMutation,
  useSaveTurnusMutation,
  useSendTestEmailMutation,
  useSetCampPhotoMutation,
  useUpdateCampBrandingMutation,
  useUpdateCampMutation,
  useUploadDeclarationFileMutation,
} from '@/core/camps';

// The list shows names and slugs, so it is refetched after any change.
export const useCreateCampMutation = (organisationId: string) => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (body: CreateCampBody) => campsService.create(organisationId, body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: campListKeys.camps(organisationId) }),
  });
};

// Every logo change answers with the branding as it now is; the preview shows it too.
function useLogoMutation<Variables>(
  organisationId: string,
  campId: string,
  mutationFn: (variables: Variables) => Promise<CampBranding>,
) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn,
    onSuccess: async (branding) => {
      queryClient.setQueryData(campsKeys.branding(organisationId, campId), branding);
      await queryClient.invalidateQueries({ queryKey: campsKeys.preview(organisationId, campId) });
    },
  });
}

export const useSetCampLogoMutation = (organisationId: string, campId: string) =>
  useLogoMutation(organisationId, campId, (file: File) => campsService.setLogo(organisationId, campId, file));

export const useRemoveCampLogoMutation = (organisationId: string, campId: string) =>
  useLogoMutation<void>(organisationId, campId, () => campsService.removeLogo(organisationId, campId));

export const useRemoveTurnusMutation = (organisationId: string, campId: string) => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (turnusId: string) => campsService.removeTurnus(organisationId, turnusId),
    onSuccess: () => invalidateCampTurnusy(queryClient, organisationId, campId),
  });
};

export const useTurnusCleanupQuery = (organisationId: string, turnusId: string | null) =>
  useQuery({
    queryKey: campsKeys.turnusCleanup(organisationId, turnusId ?? ''),
    queryFn:
      turnusId === null ? skipToken : ({ signal }) => campsService.getTurnusCleanup(organisationId, turnusId, signal),
  });

export const useRunTurnusCleanupMutation = (organisationId: string, turnusId: string) => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (body: RunTurnusCleanupBody) => campsService.runTurnusCleanup(organisationId, turnusId, body),
    onSuccess: (preview) => {
      const cleanupKey = campsKeys.turnusCleanup(organisationId, turnusId);

      queryClient.setQueryData(cleanupKey, preview);
      void queryClient.invalidateQueries({
        predicate: ({ queryKey }) =>
          queryKey[1] === organisationId &&
          !(queryKey[0] === cleanupKey[0] && queryKey[2] === cleanupKey[2] && queryKey[3] === cleanupKey[3]),
      });
    },
  });
};

export const useDiscountCodesQuery = (organisationId: string, campId: string) =>
  useQuery({
    queryKey: campsKeys.discountCodes(organisationId, campId),
    queryFn: ({ signal }) => campsService.listDiscountCodes(organisationId, campId, signal),
  });

export const useCreateDiscountCodeMutation = (organisationId: string, campId: string) => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (body: CreateDiscountCodeBody) => campsService.createDiscountCode(organisationId, campId, body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: campsKeys.discountCodes(organisationId, campId) }),
  });
};

export const useUpdateDiscountCodeMutation = (organisationId: string, campId: string) => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ discountCodeId, body }: { discountCodeId: string; body: UpdateDiscountCodeBody }) =>
      campsService.updateDiscountCode(organisationId, discountCodeId, body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: campsKeys.discountCodes(organisationId, campId) }),
  });
};

export const useRemoveDiscountCodeMutation = (organisationId: string, campId: string) => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (discountCodeId: string) => campsService.removeDiscountCode(organisationId, discountCodeId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: campsKeys.discountCodes(organisationId, campId) }),
  });
};

// Puts a published version back as the draft, dropping every edit since; its PDFs stay the uploads they were.
export const useDiscardRegistrationFormDraftMutation = (organisationId: string, campId: string) => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (version: number) => {
      const published = await campsService.getRegistrationFormVersion(organisationId, campId, version);

      return campsService.saveRegistrationFormDraft(organisationId, campId, {
        definition: published.definition,
        maxParticipants: published.maxParticipants,
        declarations: published.declarations.map(({ file, ...declaration }) => ({
          ...declaration,
          fileId: file?.id ?? null,
        })),
      });
    },
    onSuccess: (form) => queryClient.setQueryData(campsKeys.registrationForm(organisationId, campId), form),
  });
};

export const useSaveEmailTextMutation = (organisationId: string, campId: string, type: EmailType) => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (body: CampEmailTextBody | null) =>
      body === null
        ? campsService.resetEmailText(organisationId, campId, type)
        : campsService.saveEmailText(organisationId, campId, type, body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: campsKeys.emailTexts(organisationId, campId) }),
  });
};

export const useConsentsQuery = (organisationId: string, campId: string) =>
  useQuery({
    queryKey: campsKeys.consents(organisationId, campId),
    queryFn: ({ signal }) => campsService.consents(organisationId, campId, signal),
  });

export const useConsentQuery = (organisationId: string, campId: string, consentId: string | null) =>
  useQuery({
    queryKey: campsKeys.consent(organisationId, campId, consentId ?? ''),
    queryFn:
      consentId === null ? skipToken : ({ signal }) => campsService.consent(organisationId, campId, consentId, signal),
  });

// Creating or publishing answers the Consent with every version; the list shows its newest.
export const useSaveConsentMutation = (organisationId: string, campId: string) => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ consentId, content }: { consentId: string | null; content: ConsentContent }) =>
      consentId === null
        ? campsService.createConsent(organisationId, campId, content)
        : campsService.publishConsent(organisationId, campId, consentId, content),
    onSuccess: (consent) => {
      queryClient.setQueryData(campsKeys.consent(organisationId, campId, consent.id), consent);
      return Promise.all([
        queryClient.invalidateQueries({ queryKey: campsKeys.consents(organisationId, campId), exact: true }),
        queryClient.invalidateQueries({ queryKey: setupProgressKeys.organisation(organisationId) }),
      ]);
    },
  });
};

export const useUploadConsentFileMutation = (organisationId: string, campId: string) =>
  useMutation({ mutationFn: (file: File) => campsService.uploadConsentFile(organisationId, campId, file) });

export const useDocumentTypesQuery = (organisationId: string, campId: string) =>
  useQuery({
    queryKey: campsKeys.documentTypes(organisationId, campId),
    queryFn: ({ signal }) => campsService.documentTypes(organisationId, campId, signal),
  });

// Every change answers or removes one type; the list is read again.
export const useDocumentTypeMutations = (organisationId: string, campId: string) => {
  const queryClient = useQueryClient();
  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: campsKeys.documentTypes(organisationId, campId) }),
      queryClient.invalidateQueries({ queryKey: setupProgressKeys.organisation(organisationId) }),
    ]);

  return {
    save: useMutation({
      mutationFn: ({ id, body }: { id: string | null; body: DocumentTypeBody }) =>
        id === null
          ? campsService.createDocumentType(organisationId, campId, body)
          : campsService.updateDocumentType(organisationId, campId, id, body),
      onSuccess: refresh,
    }),
    remove: useMutation({
      mutationFn: (id: string) => campsService.removeDocumentType(organisationId, campId, id),
      onSuccess: refresh,
    }),
    setFile: useMutation({
      mutationFn: ({ id, file }: { id: string; file: File }) =>
        campsService.setDocumentTypeFile(organisationId, campId, id, file),
      onSuccess: refresh,
    }),
    removeFile: useMutation({
      mutationFn: (id: string) => campsService.removeDocumentTypeFile(organisationId, campId, id),
      onSuccess: refresh,
    }),
  };
};

export const useHealthFormQuery = (organisationId: string, campId: string) =>
  useQuery({
    queryKey: campsKeys.healthForm(organisationId, campId),
    queryFn: ({ signal }) => campsService.getHealthForm(organisationId, campId, signal),
    enabled: organisationId !== '' && campId !== '',
  });

// Saves the Health record draft (when edited) and publishes it when asked; invalidating on settled ensures
// a refused publish still refreshes the saved draft state.
export const useSaveHealthFormMutation = (organisationId: string, campId: string) => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ draft, publish }: { draft: SaveHealthFormDraftBody | null; publish: boolean }) => {
      if (draft !== null) {
        await campsService.saveHealthFormDraft(organisationId, campId, draft);
      }

      return publish ? campsService.publishHealthForm(organisationId, campId) : null;
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: campsKeys.healthForm(organisationId, campId) }),
  });
};

export const useDiscardHealthFormDraftMutation = (organisationId: string, campId: string) => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (body: SaveHealthFormDraftBody) => campsService.saveHealthFormDraft(organisationId, campId, body),
    onSuccess: (form) => queryClient.setQueryData(campsKeys.healthForm(organisationId, campId), form),
  });
};
