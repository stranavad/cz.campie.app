import { useNavigate } from '@tanstack/react-router';

import { useGuardianDocumentsQuery } from '@/features/portal/api/portal.queries';
import { needsAction } from '@/features/portal/components/documents/requirement-status.helper';
import { selectedParticipantOf } from '@/features/portal/components/shared/selected-participant.helper';

/**
 * A Registration's documents for the child shown: the ones still to hand in, and the ones handed in.
 * @param registrationId the guardian's Registration
 * @param participantId optional Participant id pre-selected via `?dite=`
 */
export function useDocumentsPage(registrationId: string, participantId?: string) {
  const navigate = useNavigate({ from: '/organisation/portal/$registrationId/dokumenty' });
  const documents = useGuardianDocumentsQuery(registrationId);
  const participants = documents.data?.participants ?? [];
  const requirements = documents.data?.requirements ?? [];
  const selected = selectedParticipantOf(participants, participantId);
  // Without a child to hand them in for, every requirement shows in full, to read.
  const isToHandIn = (requirementId: string) =>
    selected === undefined || needsAction(selected.uploads[requirementId] ?? []);

  return {
    documents,
    selected,
    select: (dite: string) => {
      void navigate({ search: { dite }, replace: true });
    },
    switchParticipants: participants.map(({ id, firstName, uploads }) => ({
      id,
      firstName,
      left: requirements.filter((requirement) => needsAction(uploads[requirement.id] ?? [])).length,
    })),
    toHandIn: requirements.filter(({ id }) => isToHandIn(id)),
    handedIn: requirements.filter(({ id }) => !isToHandIn(id)),
  };
}
