import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { ChildRequirementParams } from '@repo/schema/documents';
import type {
  CancelHealthLogEntryBody,
  CorrectHealthIncidentBody,
  CreateHealthIncidentBody,
  CreateParticipantTickBody,
  MarkHealthRecordOnPaperBody,
  ReopenHealthRecordBody,
  SaveAdminHealthRecordBody,
  UploadHealthRecordAttachmentBody,
} from '@repo/schema/health';

import { healthKeys } from '@/features/health/api/health.keys';
import { healthService } from '@/features/health/api/health.service';

export function useTurnusHealthRecordsQuery(organisationId: string, turnusId: string | null, enabled: boolean) {
  return useQuery({
    queryKey: healthKeys.turnusList(organisationId, turnusId ?? ''),
    queryFn: ({ signal }) => healthService.turnusList(organisationId, turnusId ?? '', signal),
    enabled: enabled && organisationId !== '' && turnusId !== null && turnusId !== '',
    // Clinical view: keep fresh on focus/re-open and audit every view.
    staleTime: 0,
  });
}

export function useAdminParticipantHealthRecordQuery(
  organisationId: string,
  participantId: string | null,
  enabled: boolean,
) {
  return useQuery({
    queryKey: healthKeys.participantDetail(organisationId, participantId ?? ''),
    queryFn: ({ signal }) => healthService.participantDetail(organisationId, participantId ?? '', signal),
    enabled: enabled && organisationId !== '' && participantId !== null && participantId !== '',
    // Emergency 155 clinical view: always fetch fresh data and record the audited view.
    staleTime: 0,
  });
}

export function useSaveAdminHealthRecordMutation(organisationId: string, turnusId: string, participantId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (body: SaveAdminHealthRecordBody) =>
      healthService.saveHealthRecord(organisationId, participantId, body),
    onSuccess: (updated) => {
      queryClient.setQueryData(healthKeys.participantDetail(organisationId, participantId), updated);
      void queryClient.invalidateQueries({ queryKey: healthKeys.turnusList(organisationId, turnusId) });
    },
  });
}

export function useMarkHealthRecordOnPaperMutation(organisationId: string, turnusId: string, participantId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (body: MarkHealthRecordOnPaperBody = {}) =>
      healthService.markOnPaper(organisationId, participantId, body),
    onSuccess: (updated) => {
      queryClient.setQueryData(healthKeys.participantDetail(organisationId, participantId), updated);
      void queryClient.invalidateQueries({ queryKey: healthKeys.turnusList(organisationId, turnusId) });
    },
  });
}

export function useReopenHealthRecordMutation(organisationId: string, turnusId: string, participantId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (body: ReopenHealthRecordBody = {}) =>
      healthService.reopenHealthRecord(organisationId, participantId, body),
    onSuccess: (updated) => {
      queryClient.setQueryData(healthKeys.participantDetail(organisationId, participantId), updated);
      void queryClient.invalidateQueries({ queryKey: healthKeys.turnusList(organisationId, turnusId) });
    },
  });
}

export function useAdminHealthAttachmentMutations(organisationId: string, turnusId: string, participantId: string) {
  const queryClient = useQueryClient();
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: healthKeys.participantDetail(organisationId, participantId) });
    void queryClient.invalidateQueries({ queryKey: healthKeys.turnusList(organisationId, turnusId) });
  };

  return {
    upload: useMutation({
      mutationFn: ({ file, body }: { file: File; body?: UploadHealthRecordAttachmentBody }) =>
        healthService.uploadAttachment(organisationId, participantId, file, body),
      onSuccess: refresh,
    }),
    remove: useMutation({
      mutationFn: (attachmentId: string) => healthService.removeAttachment(organisationId, participantId, attachmentId),
      onSuccess: refresh,
    }),
  };
}

export function useHealthDocumentReviewMutations(organisationId: string, turnusId: string, participantId: string) {
  const queryClient = useQueryClient();
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: healthKeys.participantDetail(organisationId, participantId) });
    void queryClient.invalidateQueries({ queryKey: healthKeys.turnusList(organisationId, turnusId) });
  };

  return {
    refresh,
    download: useMutation({
      mutationFn: (uploadId: string) => healthService.downloadHealthDocument(organisationId, uploadId),
    }),
    approve: useMutation({
      mutationFn: (uploadId: string) => healthService.approveHealthDocument(organisationId, uploadId),
      onSuccess: refresh,
    }),
    returnUpload: useMutation({
      mutationFn: ({ uploadId, note }: { uploadId: string; note: string }) =>
        healthService.returnHealthDocument(organisationId, uploadId, { note }),
      onSuccess: refresh,
    }),
    markOnPaper: useMutation({
      mutationFn: (params: ChildRequirementParams) => healthService.markHealthDocumentOnPaper(organisationId, params),
      onSuccess: refresh,
    }),
    uploadOnBehalf: useMutation({
      mutationFn: ({ params, file }: { params: ChildRequirementParams; file: File }) =>
        healthService.uploadHealthDocumentOnBehalf(organisationId, params, file),
      onSuccess: refresh,
    }),
  };
}

export function useTurnusHealthLogQuery(
  organisationId: string,
  turnusId: string | null,
  options: { participantId?: string; includeCancelled?: boolean },
  enabled: boolean,
) {
  return useQuery({
    queryKey: healthKeys.turnusLog(organisationId, turnusId ?? '', options),
    queryFn: ({ signal }) => healthService.turnusHealthLog(organisationId, turnusId ?? '', options, signal),
    enabled: enabled && organisationId !== '' && turnusId !== null && turnusId !== '',
    staleTime: 0,
  });
}

export function useHealthIncidentRevisionsQuery(organisationId: string, incidentId: string, enabled: boolean) {
  return useQuery({
    queryKey: healthKeys.incidentRevisions(organisationId, incidentId),
    queryFn: ({ signal }) => healthService.incidentRevisions(organisationId, incidentId, signal),
    enabled: enabled && organisationId !== '' && incidentId !== '',
    staleTime: 0,
  });
}

export function useCreateHealthIncidentMutation(organisationId: string, turnusId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (body: CreateHealthIncidentBody) => healthService.createHealthIncident(organisationId, turnusId, body),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: healthKeys.turnusLogScope(organisationId, turnusId) });
    },
  });
}

export function useCorrectHealthIncidentMutation(organisationId: string, turnusId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ incidentId, body }: { incidentId: string; body: CorrectHealthIncidentBody }) =>
      healthService.correctHealthIncident(organisationId, incidentId, body),
    onSuccess: async (_data, variables) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: healthKeys.turnusLogScope(organisationId, turnusId) }),
        queryClient.invalidateQueries({ queryKey: healthKeys.incidentRevisions(organisationId, variables.incidentId) }),
      ]);
    },
  });
}

export function useCancelHealthIncidentMutation(organisationId: string, turnusId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ incidentId, body }: { incidentId: string; body: CancelHealthLogEntryBody }) =>
      healthService.cancelHealthIncident(organisationId, incidentId, body),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: healthKeys.turnusLogScope(organisationId, turnusId) });
    },
  });
}

export function useCreateParticipantTickMutation(organisationId: string, turnusId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (body: CreateParticipantTickBody) =>
      healthService.createParticipantTick(organisationId, turnusId, body),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: healthKeys.turnusLogScope(organisationId, turnusId) });
    },
  });
}

export function useCancelParticipantTickMutation(organisationId: string, turnusId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ tickId, body }: { tickId: string; body: CancelHealthLogEntryBody }) =>
      healthService.cancelParticipantTick(organisationId, tickId, body),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: healthKeys.turnusLogScope(organisationId, turnusId) });
    },
  });
}
