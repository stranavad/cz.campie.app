import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { PreviewTurnusMessageBody, SendTurnusMessageBody, TestTurnusMessageBody } from '@repo/schema/emails';

import { turnusMessagesKeys } from '@/features/turnus-messages/api/turnus-messages.keys';
import { turnusMessagesService } from '@/features/turnus-messages/api/turnus-messages.service';

export function useTurnusMessagesQuery(organisationId: string, turnusId: string | null, enabled: boolean) {
  return useQuery({
    queryKey: turnusMessagesKeys.history(organisationId, turnusId ?? ''),
    queryFn: ({ signal }) => turnusMessagesService.list(organisationId, turnusId ?? '', signal),
    enabled: enabled && organisationId !== '' && turnusId !== null && turnusId !== '',
  });
}

export function useTurnusMessagePreviewQuery(
  organisationId: string,
  turnusId: string | null,
  filter: PreviewTurnusMessageBody,
  enabled: boolean,
) {
  return useQuery({
    queryKey: turnusMessagesKeys.preview(organisationId, turnusId ?? '', filter),
    queryFn: ({ signal }) => turnusMessagesService.preview(organisationId, turnusId ?? '', filter, signal),
    enabled: enabled && organisationId !== '' && turnusId !== null && turnusId !== '',
  });
}

export function useSendTestTurnusMessageMutation(organisationId: string, turnusId: string) {
  return useMutation({
    mutationFn: (body: TestTurnusMessageBody) => turnusMessagesService.sendTest(organisationId, turnusId, body),
  });
}

export function useSendTurnusMessageMutation(organisationId: string, turnusId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (body: SendTurnusMessageBody) => turnusMessagesService.send(organisationId, turnusId, body),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: turnusMessagesKeys.history(organisationId, turnusId) });
    },
  });
}
