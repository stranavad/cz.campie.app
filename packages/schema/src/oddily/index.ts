export { ageOnStart } from '@repo/schema/camps';

export {
  assignParticipantBodySchema,
  assignParticipantResponseSchema,
  assignParticipantToOddilEndpoint,
  type AssignParticipantBody,
  type AssignParticipantResponse,
} from './oddil/assign-participant.contract.ts';
export {
  assignVedouciBodySchema,
  assignVedouciResponseSchema,
  assignVedouciToOddilEndpoint,
  type AssignVedouciBody,
  type AssignVedouciResponse,
} from './oddil/assign-vedouci.contract.ts';
export { createOddilBodySchema, createOddilEndpoint, type CreateOddilBody } from './oddil/create-oddil.contract.ts';
export { deleteOddilEndpoint } from './oddil/delete-oddil.contract.ts';
export { getOddilyBoardEndpoint } from './oddil/get-oddily-board.contract.ts';
export {
  MAX_ODDIL_NAME_LENGTH,
  MAX_ODDIL_NOTE_LENGTH,
  ODDIL_ERROR_CODES,
  oddilBoardSchema,
  oddilParamsSchema,
  oddilParticipantParamsSchema,
  oddilParticipantSchema,
  oddilSchema,
  oddilTurnusParamsSchema,
  oddilTurnusVedouciSchema,
  oddilVedouciParamsSchema,
  oddilVedouciSummarySchema,
  type Oddil,
  type OddilBoard,
  type OddilErrorCode,
  type OddilParams,
  type OddilParticipant,
  type OddilParticipantParams,
  type OddilTurnusParams,
  type OddilTurnusVedouci,
  type OddilVedouciParams,
  type OddilVedouciSummary,
} from './oddil/oddil.resource.ts';
export {
  reorderOddilyBodySchema,
  reorderOddilyEndpoint,
  reorderOddilyResponseSchema,
  type ReorderOddilyBody,
  type ReorderOddilyResponse,
} from './oddil/reorder-oddily.contract.ts';
export {
  setParticipantFriendsBodySchema,
  setParticipantFriendsEndpoint,
  setParticipantFriendsResponseSchema,
  type SetParticipantFriendsBody,
  type SetParticipantFriendsResponse,
} from './oddil/set-participant-friends.contract.ts';
export { updateOddilBodySchema, updateOddilEndpoint, type UpdateOddilBody } from './oddil/update-oddil.contract.ts';
export {
  oddilNoteSchema,
  updateOddilNoteBodySchema,
  updateOddilNoteEndpoint,
  type OddilNote,
  type UpdateOddilNoteBody,
} from './oddil/update-oddil-note.contract.ts';
export {
  calculateOddilStats,
  FRIEND_LINK_STATUSES,
  friendLinkStatus,
  PARTICIPANT_GENDERS,
  summarizeFriendLinks,
  type FriendLinkStatus,
  type FriendPlacement,
  type FriendSatisfactionSummary,
  type OddilStats,
  type OddilStatsInput,
  type ParticipantGender,
} from './stats/oddil-stats.ts';
