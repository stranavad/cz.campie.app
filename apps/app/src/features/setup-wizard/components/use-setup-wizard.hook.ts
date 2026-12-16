import { useNavigate } from '@tanstack/react-router';

import { membershipAllows, useCurrentMembership } from '@/core/account';
import { useCampsQuery } from '@/core/camp-list';
import { useSetupProgressQuery } from '@/core/setup-progress';
import type { WizardStepItem } from '@/features/setup-wizard/components/wizard-step-bar';

export function useSetupWizard(requestedCampId: string | undefined, requestedStep: number | undefined) {
  const navigate = useNavigate();
  const { membership, isLoading: isMembershipLoading, isSignedOut } = useCurrentMembership();
  const organisation = membership?.organisation;
  const organisationId = organisation?.id ?? '';
  const canRead = membershipAllows(membership, 'campSettings', 'read');
  const canWrite = membershipAllows(membership, 'campSettings', 'write');
  const isOwner = membership?.owner === true;

  const camps = useCampsQuery(organisationId, canRead && organisationId !== '');
  const progress = useSetupProgressQuery(organisationId, canRead && organisationId !== '');

  const campList = camps.data ?? [];
  const activeCamp =
    campList.find(({ id }) => id === requestedCampId) ??
    campList.find(({ id }) => id === progress.data?.campId) ??
    campList[0];

  const steps: readonly WizardStepItem[] =
    progress.data === undefined
      ? []
      : [
          { number: 1, key: 'bankAccount', done: progress.data.bankAccount },
          { number: 2, key: 'campDetails', done: progress.data.campDetails },
          { number: 3, key: 'turnus', done: progress.data.turnus },
          { number: 4, key: 'registrationForm', done: progress.data.registrationForm },
          { number: 5, key: 'launch', done: progress.data.wizardCompletedAt !== null },
        ];

  const firstIncomplete = steps.find((item) => !item.done && (item.number !== 1 || isOwner))?.number ?? 5;
  const currentStep = requestedStep ?? firstIncomplete;

  const goToStep = (nextStep: number) => {
    void navigate({
      to: '/platform/pruvodce',
      search: { tabor: activeCamp?.id, krok: nextStep },
    });
  };

  return {
    isSignedOut,
    isLoading: isMembershipLoading || (canRead && organisationId !== '' && (camps.isPending || progress.isPending)),
    isError: canRead && (camps.isError || progress.isError),
    canRead,
    canWrite,
    isOwner,
    organisation,
    activeCamp,
    progress: progress.data,
    steps,
    currentStep,
    goToStep,
  };
}
