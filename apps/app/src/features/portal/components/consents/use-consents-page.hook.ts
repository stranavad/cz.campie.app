import { useNavigate } from '@tanstack/react-router';
import { useRef, useState } from 'react';

import { useGuardianConsentsQuery } from '@/features/portal/api/portal.queries';
import { selectedParticipantOf } from '@/features/portal/components/shared/selected-participant.helper';

/**
 * A Registration's Consents by child, and which one is open: the one the guardian opened, else the child's
 * first one still to sign, else the first Consent in the list so desktop detail always shows one.
 * @param registrationId the guardian's Registration
 * @param participantId optional Participant id pre-selected via `?dite=`
 */
export function useConsentsPage(registrationId: string, participantId?: string) {
  const navigate = useNavigate({ from: '/organisation/portal/$registrationId/souhlasy' });
  const consents = useGuardianConsentsQuery(registrationId);
  const participants = consents.data?.participants ?? [];
  const selected = selectedParticipantOf(participants, participantId);
  const [opened, setOpened] = useState<{ participantId: string; consentId: string } | null>(null);
  const detailRef = useRef<HTMLDivElement>(null);
  const openId =
    opened !== null && opened.participantId === selected?.id
      ? opened.consentId
      : (selected?.consents.find(({ state }) => state === 'unsigned')?.consentId ?? selected?.consents[0]?.consentId);

  return {
    consents,
    selected,
    openId,
    detailRef,
    select: (dite: string) => {
      void navigate({ search: { dite }, replace: true });
    },
    switchParticipants: participants.map(({ id, firstName, consents: list }) => ({
      id,
      firstName,
      left: list.filter(({ state }) => state === 'unsigned').length,
    })),
    isOpen: (consentId: string) => consentId === openId,
    open: (participantId: string, consentId: string) => {
      setOpened({ participantId, consentId });
      detailRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    },
  };
}
