import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type {
  AssignParticipantBody,
  AssignVedouciBody,
  CreateOddilBody,
  OddilBoard,
  ReorderOddilyBody,
  SetParticipantFriendsBody,
  UpdateOddilBody,
  UpdateOddilNoteBody,
} from '@repo/schema/oddily';

import { participantListKeys } from '@/core/participant-list';
import { selectedTurnusKeys } from '@/core/selected-turnus';
import { oddilyKeys } from '@/features/oddily/api/oddily.keys';
import { oddilyService } from '@/features/oddily/api/oddily.service';

export function useOddilyBoardQuery(organisationId: string, turnusId: string | null, enabled: boolean) {
  return useQuery({
    queryKey: oddilyKeys.board(organisationId, turnusId ?? ''),
    queryFn: ({ signal }) => oddilyService.getBoard(organisationId, turnusId ?? '', signal),
    enabled: enabled && organisationId !== '' && turnusId !== null,
  });
}

export function useCreateOddilMutation(organisationId: string, turnusId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (body: CreateOddilBody) => oddilyService.createOddil(organisationId, turnusId, body),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: oddilyKeys.board(organisationId, turnusId) }),
        queryClient.invalidateQueries({ queryKey: selectedTurnusKeys.organisation(organisationId) }),
      ]);
    },
  });
}

export function useUpdateOddilMutation(organisationId: string, turnusId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ oddilId, body }: { oddilId: string; body: UpdateOddilBody }) =>
      oddilyService.updateOddil(organisationId, turnusId, oddilId, body),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: oddilyKeys.board(organisationId, turnusId) }),
        queryClient.invalidateQueries({ queryKey: selectedTurnusKeys.organisation(organisationId) }),
        queryClient.invalidateQueries({ queryKey: participantListKeys.organisation(organisationId) }),
      ]);
    },
  });
}

export function useReorderOddilyMutation(organisationId: string, turnusId: string) {
  const queryClient = useQueryClient();
  const boardKey = oddilyKeys.board(organisationId, turnusId);

  return useMutation({
    mutationFn: (body: ReorderOddilyBody) => oddilyService.reorderOddily(organisationId, turnusId, body),
    onMutate: async (body) => {
      await queryClient.cancelQueries({ queryKey: boardKey });
      const previous = queryClient.getQueryData<OddilBoard>(boardKey);

      if (previous !== undefined) {
        const byId = new Map(previous.oddily.map((oddil) => [oddil.id, oddil]));
        const nextOddily = body.oddilIds
          .map((id, position) => {
            const found = byId.get(id);

            return found === undefined ? null : { ...found, position };
          })
          .filter((item): item is NonNullable<typeof item> => item !== null);

        if (nextOddily.length === previous.oddily.length) {
          queryClient.setQueryData<OddilBoard>(boardKey, { ...previous, oddily: nextOddily });
        }
      }

      return { previous };
    },
    onError: (_error, _variables, context) => {
      if (context?.previous !== undefined) {
        queryClient.setQueryData(boardKey, context.previous);
      }
    },
    onSettled: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: boardKey }),
        queryClient.invalidateQueries({ queryKey: selectedTurnusKeys.organisation(organisationId) }),
      ]);
    },
  });
}

export function useDeleteOddilMutation(organisationId: string, turnusId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (oddilId: string) => oddilyService.deleteOddil(organisationId, turnusId, oddilId),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: oddilyKeys.board(organisationId, turnusId) }),
        queryClient.invalidateQueries({ queryKey: selectedTurnusKeys.organisation(organisationId) }),
        queryClient.invalidateQueries({ queryKey: participantListKeys.organisation(organisationId) }),
      ]);
    },
  });
}

export function useAssignParticipantMutation(organisationId: string, turnusId: string) {
  const queryClient = useQueryClient();
  const boardKey = oddilyKeys.board(organisationId, turnusId);
  const mutationKey = [...boardKey, 'assign'] as const;

  return useMutation({
    mutationKey,
    mutationFn: ({ participantId, body }: { participantId: string; body: AssignParticipantBody }) =>
      oddilyService.assignParticipant(organisationId, turnusId, participantId, body),
    onMutate: async ({ participantId, body }) => {
      await queryClient.cancelQueries({ queryKey: boardKey });
      const current = queryClient.getQueryData<OddilBoard>(boardKey);
      const previousAssignments = new Map<string, string | null>();

      if (current !== undefined) {
        const target = current.participants.find((item) => item.id === participantId);
        const movedIds = new Set<string>([participantId]);

        if (body.includeFriends && target !== undefined) {
          for (const friendId of target.friendIds) {
            movedIds.add(friendId);
          }
        }

        for (const participant of current.participants) {
          if (movedIds.has(participant.id)) {
            previousAssignments.set(participant.id, participant.oddilId);
          }
        }

        queryClient.setQueryData<OddilBoard>(boardKey, {
          ...current,
          participants: current.participants.map((participant) =>
            movedIds.has(participant.id) ? { ...participant, oddilId: body.oddilId } : participant,
          ),
        });
      }

      return { previousAssignments };
    },
    onError: (_error, { body }, context) => {
      const previousAssignments = context?.previousAssignments;

      if (previousAssignments === undefined || previousAssignments.size === 0) {
        return;
      }

      // Restore only the participants this failed move touched (and still holding its optimistic value)
      // so concurrent in-flight moves of other participants are never wiped out.
      queryClient.setQueryData<OddilBoard>(boardKey, (current) => {
        if (current === undefined) {
          return current;
        }

        return {
          ...current,
          participants: current.participants.map((participant) => {
            if (!previousAssignments.has(participant.id) || participant.oddilId !== body.oddilId) {
              return participant;
            }

            return { ...participant, oddilId: previousAssignments.get(participant.id) ?? null };
          }),
        };
      });
    },
    onSettled: async () => {
      if (queryClient.isMutating({ mutationKey }) <= 1) {
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: boardKey }),
          queryClient.invalidateQueries({ queryKey: participantListKeys.organisation(organisationId) }),
        ]);
      }
    },
  });
}

export function useSetParticipantFriendsMutation(organisationId: string, turnusId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ participantId, body }: { participantId: string; body: SetParticipantFriendsBody }) =>
      oddilyService.setParticipantFriends(organisationId, turnusId, participantId, body),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: oddilyKeys.board(organisationId, turnusId) });
    },
  });
}

export function useUpdateOddilNoteMutation(organisationId: string, turnusId: string) {
  const queryClient = useQueryClient();
  const boardKey = oddilyKeys.board(organisationId, turnusId);
  const mutationKey = [...boardKey, 'note'] as const;

  return useMutation({
    mutationKey,
    mutationFn: ({ participantId, body }: { participantId: string; body: UpdateOddilNoteBody }) =>
      oddilyService.updateOddilNote(organisationId, turnusId, participantId, body),
    onMutate: async ({ participantId, body }) => {
      await queryClient.cancelQueries({ queryKey: boardKey });
      const current = queryClient.getQueryData<OddilBoard>(boardKey);
      const target = current?.participants.find((item) => item.id === participantId);
      const previous = target === undefined ? null : { note: target.note, campFriendHandled: target.campFriendHandled };

      if (current !== undefined && target !== undefined) {
        queryClient.setQueryData<OddilBoard>(boardKey, {
          ...current,
          participants: current.participants.map((participant) =>
            participant.id === participantId
              ? {
                  ...participant,
                  note: body.note ?? participant.note,
                  campFriendHandled: body.campFriendHandled ?? participant.campFriendHandled,
                }
              : participant,
          ),
        });
      }

      return { previous };
    },
    onError: (_error, { participantId, body }, context) => {
      const previous = context?.previous;

      if (previous === null || previous === undefined) {
        return;
      }

      queryClient.setQueryData<OddilBoard>(boardKey, (current) => {
        if (current === undefined) {
          return current;
        }

        return {
          ...current,
          participants: current.participants.map((participant) => {
            if (participant.id !== participantId) {
              return participant;
            }

            return {
              ...participant,
              note: body.note !== undefined && participant.note === body.note ? previous.note : participant.note,
              campFriendHandled:
                body.campFriendHandled !== undefined && participant.campFriendHandled === body.campFriendHandled
                  ? previous.campFriendHandled
                  : participant.campFriendHandled,
            };
          }),
        };
      });
    },
    onSettled: async () => {
      if (queryClient.isMutating({ mutationKey }) <= 1) {
        await queryClient.invalidateQueries({ queryKey: boardKey });
      }
    },
  });
}

export function useAssignVedouciMutation(organisationId: string, turnusId: string) {
  const queryClient = useQueryClient();
  const boardKey = oddilyKeys.board(organisationId, turnusId);

  return useMutation({
    mutationFn: ({ vedouciId, body }: { vedouciId: string; body: AssignVedouciBody }) =>
      oddilyService.assignVedouci(organisationId, turnusId, vedouciId, body),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: boardKey });
    },
  });
}
