import { linkOptions } from '@tanstack/react-router';

import { useSetupProgressQuery } from '@/core/setup-progress';

// The 5 Wave 1 steps to launch registrations, each with whether it is done and its wizard step link.
// Hidden once the organiser finishes Step 5 (wizardCompletedAt set).
export function useSetupSteps(organisationId: string, isOwner: boolean) {
  const { data } = useSetupProgressQuery(organisationId);

  if (data === undefined) {
    return null;
  }

  const tabor = data.campId ?? undefined;
  const steps = [
    {
      key: 'bankAccount',
      done: data.bankAccount,
      // The Organisation's settings are the Owners'; other admins read who sets it.
      link: isOwner ? linkOptions({ to: '/platform/pruvodce', search: { tabor, krok: 1 } }) : null,
    },
    {
      key: 'campDetails',
      done: data.campDetails,
      link: linkOptions({ to: '/platform/pruvodce', search: { tabor, krok: 2 } }),
    },
    {
      key: 'turnus',
      done: data.turnus,
      link: linkOptions({ to: '/platform/pruvodce', search: { tabor, krok: 3 } }),
    },
    {
      key: 'registrationForm',
      done: data.registrationForm,
      link: linkOptions({ to: '/platform/pruvodce', search: { tabor, krok: 4 } }),
    },
    {
      key: 'launch',
      done: data.wizardCompletedAt !== null,
      link: linkOptions({ to: '/platform/pruvodce', search: { tabor, krok: 5 } }),
    },
  ] as const;

  const done = steps.filter((step) => step.done).length;
  const firstOpenIndex = steps.findIndex((step) => !step.done && step.link !== null);
  const nextStep = firstOpenIndex === -1 ? 5 : firstOpenIndex + 1;

  return {
    steps,
    done,
    isComplete: data.wizardCompletedAt !== null,
    wizardLink: linkOptions({ to: '/platform/pruvodce', search: { tabor, krok: nextStep } }),
  };
}
