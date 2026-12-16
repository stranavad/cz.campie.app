/**
 * Pick which child a portal screen shows: the Participant matching `?dite=`, else the first one.
 * @param participants the Registration's children
 * @param requestedId optional Participant id from URL search params
 */
export function selectedParticipantOf<Participant extends { id: string }>(
  participants: readonly Participant[],
  requestedId?: string,
): Participant | undefined {
  return participants.find(({ id }) => id === requestedId) ?? participants[0];
}
