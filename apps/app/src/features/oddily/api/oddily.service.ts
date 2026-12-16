import {
  assignParticipantToOddilEndpoint,
  assignVedouciToOddilEndpoint,
  createOddilEndpoint,
  deleteOddilEndpoint,
  getOddilyBoardEndpoint,
  reorderOddilyEndpoint,
  setParticipantFriendsEndpoint,
  updateOddilEndpoint,
  updateOddilNoteEndpoint,
  type AssignParticipantBody,
  type AssignVedouciBody,
  type CreateOddilBody,
  type ReorderOddilyBody,
  type SetParticipantFriendsBody,
  type UpdateOddilBody,
  type UpdateOddilNoteBody,
} from '@repo/schema/oddily';

import { apiClient } from '@/lib/api';

export const oddilyService = {
  getBoard(organisationId: string, turnusId: string, signal?: AbortSignal) {
    return apiClient.request(getOddilyBoardEndpoint, {
      organisationId,
      params: { turnusId },
      signal,
    });
  },

  createOddil(organisationId: string, turnusId: string, body: CreateOddilBody) {
    return apiClient.request(createOddilEndpoint, {
      organisationId,
      params: { turnusId },
      body,
    });
  },

  updateOddil(organisationId: string, turnusId: string, oddilId: string, body: UpdateOddilBody) {
    return apiClient.request(updateOddilEndpoint, {
      organisationId,
      params: { turnusId, oddilId },
      body,
    });
  },

  reorderOddily(organisationId: string, turnusId: string, body: ReorderOddilyBody) {
    return apiClient.request(reorderOddilyEndpoint, {
      organisationId,
      params: { turnusId },
      body,
    });
  },

  deleteOddil(organisationId: string, turnusId: string, oddilId: string) {
    return apiClient.request(deleteOddilEndpoint, {
      organisationId,
      params: { turnusId, oddilId },
    });
  },

  assignParticipant(organisationId: string, turnusId: string, participantId: string, body: AssignParticipantBody) {
    return apiClient.request(assignParticipantToOddilEndpoint, {
      organisationId,
      params: { turnusId, participantId },
      body,
    });
  },

  setParticipantFriends(
    organisationId: string,
    turnusId: string,
    participantId: string,
    body: SetParticipantFriendsBody,
  ) {
    return apiClient.request(setParticipantFriendsEndpoint, {
      organisationId,
      params: { turnusId, participantId },
      body,
    });
  },

  updateOddilNote(organisationId: string, turnusId: string, participantId: string, body: UpdateOddilNoteBody) {
    return apiClient.request(updateOddilNoteEndpoint, {
      organisationId,
      params: { turnusId, participantId },
      body,
    });
  },

  assignVedouci(organisationId: string, turnusId: string, vedouciId: string, body: AssignVedouciBody) {
    return apiClient.request(assignVedouciToOddilEndpoint, {
      organisationId,
      params: { turnusId, vedouciId },
      body,
    });
  },
};
