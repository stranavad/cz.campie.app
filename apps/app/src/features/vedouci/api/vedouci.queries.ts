import { skipToken, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type {
  CarryoverVedouciVypisBody,
  CreateVedouciBody,
  RenameVedouciDocumentBody,
  SetVedouciTurnusyBody,
  StartVedouciExportBody,
  UpdateVedouciBody,
  UpdateVedouciVypisBody,
  VedouciDetail,
  VedouciTurnusAssignment,
} from '@repo/schema/vedouci';

import { vedouciKeys } from '@/features/vedouci/api/vedouci.keys';
import { vedouciService } from '@/features/vedouci/api/vedouci.service';

function replaceAssignment(detail: VedouciDetail | undefined, updated: VedouciTurnusAssignment) {
  if (detail === undefined) {
    return undefined;
  }

  return {
    ...detail,
    turnusAssignments: detail.turnusAssignments.map((item) => (item.turnusId === updated.turnusId ? updated : item)),
  };
}

export function useVedouciRosterQuery(
  organisationId: string,
  campId: string | null,
  turnusId: string | undefined,
  enabled: boolean,
) {
  return useQuery({
    queryKey: vedouciKeys.roster(organisationId, campId ?? '', turnusId),
    queryFn: ({ signal }) => vedouciService.list(organisationId, campId ?? '', turnusId, signal),
    enabled: enabled && organisationId !== '' && campId !== null,
  });
}

export function useVedouciDetailQuery(organisationId: string, vedouciId: string, enabled: boolean) {
  return useQuery({
    queryKey: vedouciKeys.detail(organisationId, vedouciId),
    queryFn: ({ signal }) => vedouciService.get(organisationId, vedouciId, signal),
    enabled: enabled && organisationId !== '' && vedouciId !== '',
    // Viewing detail reads encrypted rodné číslo and writes an audit entry.
    staleTime: 0,
  });
}

export function useCreateVedouciMutation(organisationId: string, campId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (body: CreateVedouciBody) => vedouciService.create(organisationId, campId, body),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: vedouciKeys.rosters(organisationId) });
    },
  });
}

export function useUpdateVedouciMutation(organisationId: string, vedouciId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (body: UpdateVedouciBody) => vedouciService.update(organisationId, vedouciId, body),
    onSuccess: async (updated) => {
      queryClient.setQueryData(vedouciKeys.detail(organisationId, vedouciId), updated);
      await queryClient.invalidateQueries({ queryKey: vedouciKeys.rosters(organisationId) });
    },
  });
}

export function useDeleteVedouciMutation(organisationId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (vedouciId: string) => vedouciService.remove(organisationId, vedouciId),
    onSuccess: async (_data, vedouciId) => {
      queryClient.removeQueries({ queryKey: vedouciKeys.detail(organisationId, vedouciId) });
      await queryClient.invalidateQueries({ queryKey: vedouciKeys.rosters(organisationId) });
    },
  });
}

export function useSetVedouciTurnusyMutation(organisationId: string, vedouciId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (body: SetVedouciTurnusyBody) => vedouciService.setTurnusy(organisationId, vedouciId, body),
    onSuccess: async (turnusAssignments) => {
      queryClient.setQueryData<VedouciDetail>(vedouciKeys.detail(organisationId, vedouciId), (current) =>
        current === undefined ? undefined : { ...current, turnusAssignments },
      );
      await queryClient.invalidateQueries({ queryKey: vedouciKeys.rosters(organisationId) });
    },
  });
}

export function useUpdateVedouciVypisMutation(organisationId: string, vedouciId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ turnusId, body }: { turnusId: string; body: UpdateVedouciVypisBody }) =>
      vedouciService.updateVypis(organisationId, vedouciId, turnusId, body),
    onSuccess: async (updated) => {
      queryClient.setQueryData<VedouciDetail>(vedouciKeys.detail(organisationId, vedouciId), (current) =>
        replaceAssignment(current, updated),
      );
      await queryClient.invalidateQueries({ queryKey: vedouciKeys.rosters(organisationId) });
    },
  });
}

export function useUploadVedouciVypisScanMutation(organisationId: string, vedouciId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ turnusId, file }: { turnusId: string; file: File }) =>
      vedouciService.uploadVypisScan(organisationId, vedouciId, turnusId, file),
    onSuccess: async (updated) => {
      queryClient.setQueryData<VedouciDetail>(vedouciKeys.detail(organisationId, vedouciId), (current) =>
        replaceAssignment(current, updated),
      );
      await queryClient.invalidateQueries({ queryKey: vedouciKeys.rosters(organisationId) });
    },
  });
}

export function useDeleteVedouciVypisScanMutation(organisationId: string, vedouciId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (turnusId: string) => vedouciService.deleteVypisScan(organisationId, vedouciId, turnusId),
    onSuccess: async (updated) => {
      queryClient.setQueryData<VedouciDetail>(vedouciKeys.detail(organisationId, vedouciId), (current) =>
        replaceAssignment(current, updated),
      );
      await queryClient.invalidateQueries({ queryKey: vedouciKeys.rosters(organisationId) });
    },
  });
}

export function useCarryoverVedouciVypisMutation(organisationId: string, vedouciId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ turnusId, body }: { turnusId: string; body: CarryoverVedouciVypisBody }) =>
      vedouciService.carryoverVypis(organisationId, vedouciId, turnusId, body),
    onSuccess: async (updated) => {
      queryClient.setQueryData<VedouciDetail>(vedouciKeys.detail(organisationId, vedouciId), (current) =>
        replaceAssignment(current, updated),
      );
      await queryClient.invalidateQueries({ queryKey: vedouciKeys.rosters(organisationId) });
    },
  });
}

export function useUploadVedouciDocumentMutation(organisationId: string, vedouciId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (file: File) => vedouciService.uploadDocument(organisationId, vedouciId, file),
    onSuccess: async (created) => {
      queryClient.setQueryData<VedouciDetail>(vedouciKeys.detail(organisationId, vedouciId), (current) =>
        current === undefined ? undefined : { ...current, documents: [...current.documents, created] },
      );
      await queryClient.invalidateQueries({ queryKey: vedouciKeys.rosters(organisationId) });
    },
  });
}

export function useRenameVedouciDocumentMutation(organisationId: string, vedouciId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ documentId, body }: { documentId: string; body: RenameVedouciDocumentBody }) =>
      vedouciService.renameDocument(organisationId, vedouciId, documentId, body),
    onSuccess: async (renamed) => {
      queryClient.setQueryData<VedouciDetail>(vedouciKeys.detail(organisationId, vedouciId), (current) =>
        current === undefined
          ? undefined
          : {
              ...current,
              documents: current.documents.map((doc) => (doc.id === renamed.id ? renamed : doc)),
            },
      );
      await queryClient.invalidateQueries({ queryKey: vedouciKeys.rosters(organisationId) });
    },
  });
}

export function useDeleteVedouciDocumentMutation(organisationId: string, vedouciId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (documentId: string) => vedouciService.removeDocument(organisationId, vedouciId, documentId),
    onSuccess: async (_data, documentId) => {
      queryClient.setQueryData<VedouciDetail>(vedouciKeys.detail(organisationId, vedouciId), (current) =>
        current === undefined
          ? undefined
          : { ...current, documents: current.documents.filter((doc) => doc.id !== documentId) },
      );
      await queryClient.invalidateQueries({ queryKey: vedouciKeys.rosters(organisationId) });
    },
  });
}

export function useOpenVedouciFileMutation() {
  return useMutation({
    mutationFn: async (requestLink: () => Promise<{ url: string }>) => {
      const link = await requestLink();

      window.open(link.url, '_blank', 'noopener,noreferrer');
    },
  });
}

const EXPORT_POLLS = 80;

export function useStartVedouciExportMutation(organisationId: string, campId: string) {
  return useMutation({
    mutationFn: (body: StartVedouciExportBody) => vedouciService.startExport(organisationId, campId, body),
  });
}

export function useVedouciExportQuery(organisationId: string, exportId: string | null) {
  const queryKey = vedouciKeys.export(organisationId, exportId ?? '');
  const polls = useQueryClient().getQueryState(queryKey)?.dataUpdateCount ?? 0;
  const query = useQuery({
    queryKey,
    queryFn:
      exportId === null || organisationId === ''
        ? skipToken
        : ({ signal }) => vedouciService.getExport(organisationId, exportId, signal),
    staleTime: 0,
    refetchInterval: ({ state }) => {
      if (state.status === 'error' || state.data?.status === 'expired') {
        return false;
      }

      if (state.data?.status === 'ready') {
        return 4 * 60_000;
      }

      return state.dataUpdateCount < EXPORT_POLLS ? 1500 : false;
    },
  });

  return { ...query, gaveUp: query.data?.status === 'pending' && polls >= EXPORT_POLLS };
}
