import { useCurrentMembership } from '@/core/account';
import { useTurnusyQuery } from '@/core/camp-list';
import { useRegistrationFormQuery } from '@/features/camps/api/camps.queries';

export type CampWindowStatus = 'open' | 'notYetOpen' | 'closed' | 'pendingApproval' | 'formUnpublished' | null;

// The Camp's Registration state read from its Turnusy, Organisation approval and published form: never open
// while the Organisation is pending approval or the Camp has no published registration form.
export function useCampWindowStatus(organisationId: string, campId: string): CampWindowStatus {
  const { membership } = useCurrentMembership();
  const turnusy = useTurnusyQuery(organisationId, campId).data ?? [];
  const form = useRegistrationFormQuery(organisationId, campId);

  if (turnusy.length === 0) {
    return null;
  }

  const organisationStatus = membership?.organisation.status;
  const hasPublishedForm = form.data !== undefined && form.data.latest !== null;
  const hasOpenTurnus = turnusy.some(({ availability }) => availability === 'open');
  const hasUpcomingTurnus = turnusy.some(({ availability }) => availability === 'not_yet_open');

  if (hasOpenTurnus) {
    if (organisationStatus === 'pending') {
      return 'pendingApproval';
    }

    if (organisationStatus !== 'approved') {
      return 'closed';
    }

    if (form.isPending) {
      return null;
    }

    return hasPublishedForm ? 'open' : 'formUnpublished';
  }

  if (hasUpcomingTurnus) {
    if (organisationStatus === 'pending') {
      return 'pendingApproval';
    }

    if (form.data !== undefined && !hasPublishedForm) {
      return 'formUnpublished';
    }

    return 'notYetOpen';
  }

  return 'closed';
}
