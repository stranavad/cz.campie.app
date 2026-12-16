import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type {
  PortalCampLetterBody,
  ShareLinkCampLetterBody,
  UpdateShareLinkCampLetterBody,
} from '@repo/schema/camp-letters';
import type { GuardianConsent, GuardianConsentParams, SignConsentBody } from '@repo/schema/consents';
import type { UploadDocumentParams } from '@repo/schema/documents';
import type {
  CompleteGuardianHealthRecordBody,
  GuardianHealthAttachmentParams,
  GuardianHealthRecordParams,
  GuardianParticipantHealthRecord,
  SaveGuardianHealthRecordBody,
  UploadHealthRecordAttachmentBody,
} from '@repo/schema/health';
import type {
  AddGuardianBody,
  AnswerNewFieldsBody,
  GuardianContactBody,
  GuardianEdit,
  StartPortalCardPaymentBody,
} from '@repo/schema/portal';
import type { InvoiceRequestBody } from '@repo/schema/registrations';

import { portalKeys } from '@/features/portal/api/portal.keys';
import { portalService } from '@/features/portal/api/portal.service';
import { clearAllStoredHealthDrafts } from '@/features/portal/components/health-record/health-record.helper';

export const useRequestLoginLinkMutation = () => useMutation({ mutationFn: portalService.requestLink });

export const useGuardianSignInMutation = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: portalService.signIn,
    // Drop any previous Guardian's cached portal data or drafts before opening the newly signed-in portal.
    onSuccess: () => {
      clearAllStoredHealthDrafts();
      queryClient.removeQueries({ queryKey: portalKeys.all });
    },
  });
};

export const useGuardianSignOutMutation = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: portalService.signOut,
    // Everything the guardian saw goes, not only the portal's queries: a shared device must not keep it.
    onSettled: () => {
      clearAllStoredHealthDrafts();
      queryClient.clear();
    },
  });
};

// The Přihláška links last five minutes, so the Registrations are fetched again before they run out.
const LINK_REFRESH_MS = 4 * 60 * 1000;

export const useGuardianRegistrationsQuery = () =>
  useQuery({
    queryKey: portalKeys.registrations(),
    queryFn: ({ signal }) => portalService.registrations(signal),
    refetchInterval: LINK_REFRESH_MS,
    retry: false,
  });

export const useGuardianEditQuery = (registrationId: string) =>
  useQuery({
    queryKey: portalKeys.edit(registrationId),
    queryFn: ({ signal }) => portalService.edit(registrationId, signal),
    retry: false,
  });

// Every edit answers with the Registration as it now stands; the overview's price may have changed too.
const useEditMutation = <Variables>(
  registrationId: string,
  mutationFn: (variables: Variables) => Promise<GuardianEdit>,
) => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn,
    onSuccess: (edit) => {
      queryClient.setQueryData(portalKeys.edit(registrationId), edit);
      void queryClient.invalidateQueries({ queryKey: portalKeys.registrations() });
      void queryClient.invalidateQueries({ queryKey: portalKeys.checklist(registrationId) });
    },
  });
};

export const useUpdateGuardianContactMutation = (registrationId: string) =>
  useEditMutation(registrationId, ({ position, body }: { position: number; body: GuardianContactBody }) =>
    portalService.updateContact(registrationId, position, body),
  );

export const useAddGuardianMutation = (registrationId: string) =>
  useEditMutation(registrationId, (body: AddGuardianBody) => portalService.addGuardian(registrationId, body));

export const useAnswerNewFieldsMutation = (registrationId: string) =>
  useEditMutation(registrationId, (body: AnswerNewFieldsBody) => portalService.answerNewFields(registrationId, body));

export const useRequestEmailChangeMutation = (registrationId: string) => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ position, email }: { position: number; email: string }) =>
      portalService.requestEmailChange(registrationId, position, email),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: portalKeys.edit(registrationId) }),
  });
};

// The overview shows the Invoice request and the payment it changes.
export const useSaveInvoiceRequestMutation = (registrationId: string) => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (body: InvoiceRequestBody) => portalService.saveInvoiceRequest(registrationId, body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: portalKeys.registrations() }),
  });
};

export const useRemoveInvoiceRequestMutation = (registrationId: string) => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: () => portalService.removeInvoiceRequest(registrationId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: portalKeys.registrations() }),
  });
};

export const useConfirmEmailChangeMutation = () => useMutation({ mutationFn: portalService.confirmEmailChange });

// Sends the guardian to Comgate once the card payment starts.
export const useStartPortalCardPaymentMutation = (registrationId: string) =>
  useMutation({
    mutationFn: (amount: StartPortalCardPaymentBody['amount']) =>
      portalService.startCardPayment(registrationId, amount),
    onSuccess: ({ redirectUrl }) => window.location.assign(redirectUrl),
  });

export const useGuardianConsentsQuery = (registrationId: string) =>
  useQuery({
    queryKey: portalKeys.consents(registrationId),
    queryFn: ({ signal }) => portalService.consents(registrationId, signal),
    retry: false,
  });

export const useGuardianConsentQuery = (params: GuardianConsentParams) =>
  useQuery({
    queryKey: portalKeys.consent(params.registrationId, params.participantId, params.consentId),
    queryFn: ({ signal }) => portalService.consent(params, signal),
  });

// A signature or a withdrawal changes the child's state in the list; a signed PDF follows from a job.
function useConsentChange<Variables>(
  params: GuardianConsentParams,
  mutationFn: (variables: Variables) => Promise<GuardianConsent>,
) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn,
    onSuccess: async (consent) => {
      queryClient.setQueryData(
        portalKeys.consent(params.registrationId, params.participantId, params.consentId),
        consent,
      );
      await queryClient.invalidateQueries({ queryKey: portalKeys.consents(params.registrationId), exact: true });
      await queryClient.invalidateQueries({ queryKey: portalKeys.checklist(params.registrationId) });
    },
  });
}

export const useSignConsentMutation = (params: GuardianConsentParams) =>
  useConsentChange(params, (body: SignConsentBody) => portalService.signConsent(params, body));

export const useWithdrawConsentMutation = (params: GuardianConsentParams) =>
  useConsentChange<void>(params, () => portalService.withdrawConsent(params));

export const useGuardianDocumentsQuery = (registrationId: string) =>
  useQuery({
    queryKey: portalKeys.documents(registrationId),
    queryFn: ({ signal }) => portalService.documents(registrationId, signal),
    retry: false,
  });

// The upload, or the replacement of a document waiting for review, answers the Registration's documents as
// they now are.
export const useUploadDocumentMutation = (registrationId: string) => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      params,
      file,
      replacing,
    }: {
      params: UploadDocumentParams;
      file: File;
      replacing: string | null;
    }) =>
      replacing === null
        ? portalService.uploadDocument(params, file)
        : portalService.replaceUpload({ registrationId: params.registrationId, uploadId: replacing }, file),
    onSuccess: async (documents) => {
      queryClient.setQueryData(portalKeys.documents(registrationId), documents);
      await queryClient.invalidateQueries({ queryKey: portalKeys.checklist(registrationId) });
    },
  });
};

export const useGuardianChecklistQuery = (registrationId: string) =>
  useQuery({
    queryKey: portalKeys.checklist(registrationId),
    queryFn: ({ signal }) => portalService.checklist(registrationId, signal),
  });

export const useGuardianHealthRecordsQuery = (registrationId: string) =>
  useQuery({
    queryKey: portalKeys.healthRecords(registrationId),
    queryFn: ({ signal }) => portalService.healthRecords(registrationId, signal),
    retry: false,
  });

export const useGuardianHealthIncidentsQuery = (registrationId: string, enabled = true) =>
  useQuery({
    queryKey: portalKeys.healthIncidents(registrationId),
    queryFn: ({ signal }) => portalService.healthIncidents(registrationId, signal),
    enabled,
    retry: false,
  });

function useHealthRecordChange<Variables>(
  registrationId: string,
  mutationFn: (variables: Variables) => Promise<GuardianParticipantHealthRecord>,
) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn,
    onSuccess: async (updated) => {
      queryClient.setQueryData(
        portalKeys.healthRecords(registrationId),
        (current: Awaited<ReturnType<typeof portalService.healthRecords>> | undefined) =>
          current === undefined
            ? current
            : {
                ...current,
                participants: current.participants.map((participant) =>
                  participant.participantId === updated.participantId ? updated : participant,
                ),
              },
      );
      await queryClient.invalidateQueries({ queryKey: portalKeys.checklist(registrationId) });
    },
  });
}

export const useSaveHealthRecordMutation = (registrationId: string) =>
  useHealthRecordChange(
    registrationId,
    ({ participantId, body }: { participantId: string; body: SaveGuardianHealthRecordBody }) =>
      portalService.saveHealthRecord({ registrationId, participantId }, body),
  );

export const useCompleteHealthRecordMutation = (registrationId: string) =>
  useHealthRecordChange(
    registrationId,
    ({ participantId, body }: { participantId: string; body: CompleteGuardianHealthRecordBody }) =>
      portalService.completeHealthRecord({ registrationId, participantId }, body),
  );

export const useUploadHealthAttachmentMutation = (registrationId: string) => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      params,
      file,
      body,
    }: {
      params: GuardianHealthRecordParams;
      file: File;
      body: UploadHealthRecordAttachmentBody;
    }) => portalService.uploadHealthAttachment(params, file, body),
    onSuccess: async (created, { params }) => {
      queryClient.setQueryData(
        portalKeys.healthRecords(registrationId),
        (current: Awaited<ReturnType<typeof portalService.healthRecords>> | undefined) =>
          current === undefined
            ? current
            : {
                ...current,
                participants: current.participants.map((participant) =>
                  participant.participantId === params.participantId
                    ? {
                        ...participant,
                        status: created.status,
                        source: participant.source ?? 'digital',
                        version: created.version,
                        attachments: [...participant.attachments, created.attachment],
                      }
                    : participant,
                ),
              },
      );
      await queryClient.invalidateQueries({ queryKey: portalKeys.checklist(registrationId) });
    },
  });
};

export const useDownloadHealthAttachmentMutation = () =>
  useMutation({
    mutationFn: (params: GuardianHealthAttachmentParams) => portalService.downloadHealthAttachment(params),
  });

export const useRemoveHealthAttachmentMutation = (registrationId: string) => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (params: GuardianHealthAttachmentParams) => portalService.removeHealthAttachment(params),
    onSuccess: (_void, params) => {
      queryClient.setQueryData(
        portalKeys.healthRecords(registrationId),
        (current: Awaited<ReturnType<typeof portalService.healthRecords>> | undefined) =>
          current === undefined
            ? current
            : {
                ...current,
                participants: current.participants.map((participant) =>
                  participant.participantId === params.participantId
                    ? {
                        ...participant,
                        attachments: participant.attachments.filter(({ id }) => id !== params.attachmentId),
                      }
                    : participant,
                ),
              },
      );
    },
  });
};

export const usePortalCampLettersQuery = (registrationId: string, enabled = true) =>
  useQuery({
    queryKey: portalKeys.campLetters(registrationId),
    queryFn: ({ signal }) => portalService.campLetters(registrationId, signal),
    enabled,
    refetchInterval: LINK_REFRESH_MS,
    retry: false,
  });

export const useCreatePortalCampLetterMutation = (registrationId: string) => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ participantId, body }: { participantId: string; body: PortalCampLetterBody }) =>
      portalService.createCampLetter(participantId, body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: portalKeys.campLetters(registrationId) }),
  });
};

export const useUpdatePortalCampLetterMutation = (registrationId: string) => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ letterId, body }: { letterId: string; body: PortalCampLetterBody }) =>
      portalService.updateCampLetter(letterId, body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: portalKeys.campLetters(registrationId) }),
  });
};

export const useDeletePortalCampLetterMutation = (registrationId: string) => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (letterId: string) => portalService.deleteCampLetter(letterId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: portalKeys.campLetters(registrationId) }),
  });
};

export const useUploadPortalCampLetterPhotoMutation = (registrationId: string) => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ letterId, file }: { letterId: string; file: File }) =>
      portalService.uploadCampLetterPhoto(letterId, file),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: portalKeys.campLetters(registrationId) }),
  });
};

export const useDeletePortalCampLetterPhotoMutation = (registrationId: string) => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (letterId: string) => portalService.deleteCampLetterPhoto(letterId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: portalKeys.campLetters(registrationId) }),
  });
};

export const useCreateCampLetterShareLinkMutation = (registrationId: string) => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (participantId: string) => portalService.createCampLetterShareLink(participantId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: portalKeys.campLetters(registrationId) }),
  });
};

export const useRevokeCampLetterShareLinkMutation = (registrationId: string) => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ participantId, shareLinkId }: { participantId: string; shareLinkId: string }) =>
      portalService.revokeCampLetterShareLink(participantId, shareLinkId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: portalKeys.campLetters(registrationId) }),
  });
};

export const useCancelShareLinkCampLetterMutation = (registrationId: string) => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ participantId, letterId }: { participantId: string; letterId: string }) =>
      portalService.cancelShareLinkCampLetter(participantId, letterId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: portalKeys.campLetters(registrationId) }),
  });
};

export const useShareLinkCampLettersQuery = (token: string) =>
  useQuery({
    queryKey: portalKeys.shareLinkCampLetters(token),
    queryFn: ({ signal }) => portalService.shareLinkCampLetters(token, signal),
    refetchInterval: LINK_REFRESH_MS,
    retry: false,
  });

export const useCreateShareLinkCampLetterMutation = (token: string) => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (body: ShareLinkCampLetterBody) => portalService.createShareLinkCampLetter(token, body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: portalKeys.shareLinkCampLetters(token) }),
  });
};

export const useUpdateShareLinkCampLetterMutation = (token: string) => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ letterId, body }: { letterId: string; body: UpdateShareLinkCampLetterBody }) =>
      portalService.updateShareLinkCampLetter(token, letterId, body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: portalKeys.shareLinkCampLetters(token) }),
  });
};

export const useDeleteShareLinkCampLetterMutation = (token: string) => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (letterId: string) => portalService.deleteShareLinkCampLetter(token, letterId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: portalKeys.shareLinkCampLetters(token) }),
  });
};

export const useUploadShareLinkCampLetterPhotoMutation = (token: string) => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ letterId, file }: { letterId: string; file: File }) =>
      portalService.uploadShareLinkCampLetterPhoto(token, letterId, file),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: portalKeys.shareLinkCampLetters(token) }),
  });
};

export const useDeleteShareLinkCampLetterPhotoMutation = (token: string) => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (letterId: string) => portalService.deleteShareLinkCampLetterPhoto(token, letterId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: portalKeys.shareLinkCampLetters(token) }),
  });
};
