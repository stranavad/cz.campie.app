import type { TurnusMessageAudienceFilter, UndeliverableParticipant } from './turnus-message.resource.ts';

export interface AudienceParticipantInput {
  readonly participantId: string;
  readonly registrationId: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly status: 'registered' | 'cancelled';
  readonly erased: boolean;
  readonly unpaid: boolean;
  readonly overdue: boolean;
  readonly hasUnsignedConsent: boolean;
  readonly hasMissingDocument: boolean;
  readonly hasUnfinishedHealthRecord: boolean;
  readonly boardingPlaceId: string | null;
  readonly oddilId: string | null;
}

export interface AudienceGuardianInput {
  readonly id: string;
  readonly registrationId: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly email: string;
  readonly phone: string | null;
}

export interface ResolvedAudienceRecipient {
  readonly registrationGuardianId: string;
  readonly email: string;
}

export interface ResolvedTurnusMessageAudience {
  readonly recipients: readonly ResolvedAudienceRecipient[];
  readonly skippedUndeliverableCount: number;
  readonly undeliverableParticipants: readonly UndeliverableParticipant[];
}

function matchesStatus(participant: AudienceParticipantInput, status: TurnusMessageAudienceFilter['status']): boolean {
  switch (status) {
    case 'all':
      return true;
    case 'unpaid':
      return participant.unpaid;
    case 'overdue':
      return participant.overdue;
    case 'unsigned_consents':
      return participant.hasUnsignedConsent;
    case 'missing_documents':
      return participant.hasMissingDocument;
    case 'unfinished_health_record':
      return participant.hasUnfinishedHealthRecord;
  }
}

function matchesFilter(participant: AudienceParticipantInput, filter: TurnusMessageAudienceFilter): boolean {
  if (participant.status !== 'registered' || participant.erased) {
    return false;
  }

  if (!matchesStatus(participant, filter.status)) {
    return false;
  }

  if (filter.boardingPlaceId !== undefined && participant.boardingPlaceId !== filter.boardingPlaceId) {
    return false;
  }

  if (filter.oddilId !== undefined && participant.oddilId !== filter.oddilId) {
    return false;
  }

  return true;
}

/**
 * Resolve the unique deliverable Guardian recipients and undeliverable matching Participants for a
 * Turnus message audience filter. Access emails are never passed in and never included.
 * @param filter the chosen audience status and optional narrowing filters
 * @param participants every Participant of the Turnus with precomputed status flags
 * @param guardiansByRegistration legal Guardians of each Registration, in position order
 * @param undeliverableEmails lowercased emails marked undeliverable in this Organisation
 */
export function resolveTurnusMessageAudience(
  filter: TurnusMessageAudienceFilter,
  participants: readonly AudienceParticipantInput[],
  guardiansByRegistration: ReadonlyMap<string, readonly AudienceGuardianInput[]>,
  undeliverableEmails: ReadonlySet<string>,
): ResolvedTurnusMessageAudience {
  const matchingParticipants = participants
    .filter((participant) => matchesFilter(participant, filter))
    .sort(
      (one, other) =>
        one.lastName.localeCompare(other.lastName, 'cs') ||
        one.firstName.localeCompare(other.firstName, 'cs') ||
        one.participantId.localeCompare(other.participantId),
    );
  const matchingRegistrationIds = new Set(matchingParticipants.map(({ registrationId }) => registrationId));
  const deliverableByEmail = new Map<string, string>();
  const skippedUndeliverableEmails = new Set<string>();

  for (const registrationId of matchingRegistrationIds) {
    for (const guardian of guardiansByRegistration.get(registrationId) ?? []) {
      const normalized = guardian.email.trim().toLowerCase();

      if (undeliverableEmails.has(normalized)) {
        skippedUndeliverableEmails.add(normalized);
      } else if (!deliverableByEmail.has(normalized)) {
        deliverableByEmail.set(normalized, guardian.id);
      }
    }
  }

  const undeliverableParticipants: UndeliverableParticipant[] = [];

  for (const participant of matchingParticipants) {
    const guardians = guardiansByRegistration.get(participant.registrationId) ?? [];
    const hasDeliverable = guardians.some((guardian) => !undeliverableEmails.has(guardian.email.trim().toLowerCase()));

    if (!hasDeliverable) {
      undeliverableParticipants.push({
        participantId: participant.participantId,
        participantName: `${participant.firstName} ${participant.lastName}`.trim(),
        guardianNames: guardians.map((guardian) => `${guardian.firstName} ${guardian.lastName}`.trim()),
        guardianPhones: guardians.flatMap((guardian) =>
          guardian.phone === null || guardian.phone.trim() === '' ? [] : [guardian.phone.trim()],
        ),
      });
    }
  }

  return {
    recipients: [...deliverableByEmail.entries()].map(([email, registrationGuardianId]) => ({
      registrationGuardianId,
      email,
    })),
    skippedUndeliverableCount: skippedUndeliverableEmails.size,
    undeliverableParticipants,
  };
}
