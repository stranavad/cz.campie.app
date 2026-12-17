import type { ConsentSummary, StarterConsent } from '@repo/schema/consents';

import { ConsentCard } from '@/features/camps/components/consents-section/consent-card';
import { ConsentStarterPicker } from '@/features/camps/components/consents-section/consent-starter-picker';

interface ConsentListProps {
  consents: readonly ConsentSummary[];
  // null: a new Consent; undefined: none opened.
  openId: string | null | undefined;
  canWrite: boolean;
  highlightStarter?: boolean;
  onOpen: (consentId: string) => void;
  onStartNew: (from: StarterConsent | null) => void;
}

// The Camp's Consents as cards to open, and where a new one starts.
export function ConsentList({
  consents,
  openId,
  canWrite,
  highlightStarter = false,
  onOpen,
  onStartNew,
}: ConsentListProps) {
  const starterPicker = canWrite ? (
    <ConsentStarterPicker highlighted={highlightStarter} onStartNew={onStartNew} />
  ) : null;

  return (
    <div className="flex min-w-0 flex-col gap-3">
      {highlightStarter ? starterPicker : null}
      {consents.map((consent) => (
        <ConsentCard
          key={consent.id}
          consent={consent}
          isSelected={openId === consent.id}
          onOpen={() => onOpen(consent.id)}
        />
      ))}
      {highlightStarter ? null : starterPicker}
    </div>
  );
}
