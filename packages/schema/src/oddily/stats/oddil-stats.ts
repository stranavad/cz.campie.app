// Gender values collected by the registration form's standard `gender` field.
export const PARTICIPANT_GENDERS = ['boy', 'girl'] as const;

export type ParticipantGender = (typeof PARTICIPANT_GENDERS)[number];

// Whether a pair of linked friends sits in the same Oddíl or not.
export const FRIEND_LINK_STATUSES = ['together', 'apart'] as const;

export type FriendLinkStatus = (typeof FRIEND_LINK_STATUSES)[number];

export interface OddilStatsInput {
  readonly gender: ParticipantGender | null;
  readonly ageOnStart: number | null;
}

export interface OddilStats {
  readonly total: number;
  readonly boys: number;
  readonly girls: number;
  readonly unknownGender: number;
  readonly minAge: number | null;
  readonly maxAge: number | null;
  readonly averageAge: number | null;
}

/**
 * Compute composition and age statistics for an Oddíl (or Unassigned), rounding average age to 1 decimal.
 * @param participants members to summarise
 */
export function calculateOddilStats(participants: readonly OddilStatsInput[]): OddilStats {
  let boys = 0;
  let girls = 0;
  let unknownGender = 0;
  let minAge: number | null = null;
  let maxAge: number | null = null;
  let ageSum = 0;
  let ageCount = 0;

  for (const participant of participants) {
    if (participant.gender === 'boy') {
      boys += 1;
    } else if (participant.gender === 'girl') {
      girls += 1;
    } else {
      unknownGender += 1;
    }

    if (participant.ageOnStart !== null) {
      if (minAge === null || participant.ageOnStart < minAge) {
        minAge = participant.ageOnStart;
      }

      if (maxAge === null || participant.ageOnStart > maxAge) {
        maxAge = participant.ageOnStart;
      }

      ageSum += participant.ageOnStart;
      ageCount += 1;
    }
  }

  return {
    total: participants.length,
    boys,
    girls,
    unknownGender,
    minAge,
    maxAge,
    averageAge: ageCount === 0 ? null : Math.round((ageSum * 10) / ageCount) / 10,
  };
}

/**
 * Tell whether two linked friends are placed together in the same Oddíl; two Unassigned friends count as apart.
 * @param oddilIdA first Participant's Oddíl id, or null when Unassigned
 * @param oddilIdB second Participant's Oddíl id, or null when Unassigned
 */
export function friendLinkStatus(oddilIdA: string | null, oddilIdB: string | null): FriendLinkStatus {
  return oddilIdA !== null && oddilIdA === oddilIdB ? 'together' : 'apart';
}

export interface FriendPlacement {
  readonly id: string;
  readonly oddilId: string | null;
  readonly friendIds: readonly string[];
}

export interface FriendSatisfactionSummary {
  readonly total: number;
  readonly together: number;
  readonly apart: number;
}

/**
 * Count unique symmetric Friend preferences across a Turnus and how many are together vs apart.
 * @param participants active Participants with their current Oddíl placement and friend ids
 */
export function summarizeFriendLinks(participants: readonly FriendPlacement[]): FriendSatisfactionSummary {
  const oddilById = new Map<string, string | null>();

  for (const participant of participants) {
    oddilById.set(participant.id, participant.oddilId);
  }

  const seenPairs = new Set<string>();
  let together = 0;
  let apart = 0;

  for (const participant of participants) {
    for (const friendId of participant.friendIds) {
      if (friendId === participant.id || !oddilById.has(friendId)) {
        continue;
      }

      const [first, second] = participant.id < friendId ? [participant.id, friendId] : [friendId, participant.id];
      const key = `${first}:${second}`;

      if (seenPairs.has(key)) {
        continue;
      }

      seenPairs.add(key);

      if (friendLinkStatus(participant.oddilId, oddilById.get(friendId) ?? null) === 'together') {
        together += 1;
      } else {
        apart += 1;
      }
    }
  }

  return { total: seenPairs.size, together, apart };
}
