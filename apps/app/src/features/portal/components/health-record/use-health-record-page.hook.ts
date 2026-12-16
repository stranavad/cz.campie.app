import { useNavigate } from '@tanstack/react-router';

import { useGuardianHealthRecordsQuery } from '@/features/portal/api/portal.queries';
import { hasCopyableInsurerOrGp } from '@/features/portal/components/health-record/health-record.helper';
import { selectedParticipantOf } from '@/features/portal/components/shared/selected-participant.helper';

/**
 * Load all Registered children's Health records for a Registration, track the `?dite=` selection, and expose
 * siblings with copyable insurer/GP details.
 * @param registrationId Registration id
 * @param participantId optional Participant id from `?dite=`
 */
export function useHealthRecordPage(registrationId: string, participantId?: string) {
  const navigate = useNavigate({ from: '/organisation/portal/$registrationId/zdravotni-list' });
  const query = useGuardianHealthRecordsQuery(registrationId);
  const participants = query.data?.participants ?? [];
  const selected = selectedParticipantOf(
    participants.map((participant) => ({ ...participant, id: participant.participantId })),
    participantId,
  );
  const copyableSiblings =
    selected === undefined
      ? []
      : participants.filter(
          (sibling) => sibling.participantId !== selected.participantId && hasCopyableInsurerOrGp(sibling),
        );

  return {
    query,
    selected,
    copyableSiblings,
    select: (dite: string) => {
      void navigate({ search: { dite }, replace: true });
    },
    switchParticipants: participants.map(({ participantId: id, firstName, status }) => ({
      id,
      firstName,
      left: status === 'filled' ? 0 : 1,
    })),
  };
}
