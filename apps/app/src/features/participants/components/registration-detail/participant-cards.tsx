import { confirmationSharesOf } from '@repo/schema/pricing';
import type { RegistrationDetail } from '@repo/schema/registrations';

import { ParticipantChecklist } from '@/features/participants/components/registration-detail/participant-checklist';
import { ParticipantDetailCard } from '@/features/participants/components/registration-detail/participant-detail-card';
import { useParticipantChecklist } from '@/features/participants/components/registration-detail/use-participant-checklist.hook';

interface ParticipantCardsProps {
  organisationId: string;
  registrationId: string;
  detail: RegistrationDetail;
  canWrite: boolean;
  canReadHealth: boolean;
  onVerify: (participantId: string, fieldId: string, optionId: string | null) => void;
  isVerifying: boolean;
}

// A card per child with its checklist; every child after the first starts folded.
export function ParticipantCards({ organisationId, registrationId, detail, onVerify, ...rest }: ParticipantCardsProps) {
  const checklistOf = useParticipantChecklist(organisationId, registrationId);
  const shares = confirmationSharesOf({
    participants: detail.participants,
    lines: detail.priceLines,
    adjustments: detail.ledger.adjustments,
    invoiced: detail.invoiceRequest?.amount ?? null,
  });
  const guardianSharePaid = detail.ledger.guardian.balance <= 0;

  return detail.participants.map((participant, index) => (
    <ParticipantDetailCard
      key={participant.id}
      organisationId={organisationId}
      participant={participant}
      turnusId={detail.turnus.id}
      turnusStartDate={detail.turnus.startDate}
      turnusEndDate={detail.turnus.endDate}
      calculatedGuardianShareCzk={shares.get(participant.position) ?? 0}
      guardianSharePaid={guardianSharePaid}
      invoiceRequest={detail.invoiceRequest}
      discounts={detail.claimedDiscounts.filter(({ participantId }) => participantId === participant.id)}
      checklist={<ParticipantChecklist checklist={checklistOf(participant)} />}
      folded={index > 0}
      onVerify={(fieldId, optionId) => onVerify(participant.id, fieldId, optionId)}
      {...rest}
    />
  ));
}
