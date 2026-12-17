import { CheckIcon, FileSignatureIcon, UndoIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { GuardianConsents } from '@repo/schema/consents';
import { czechDateTime } from '@repo/schema/shared';

import { IconTile } from '@/components/icon-tile';
import { Card } from '@/components/ui/card';
import { ConsentSignForm } from '@/features/portal/components/consents/consent-sign-form';
import { cn } from '@/lib/utils';

type PortalConsent = GuardianConsents['participants'][number]['consents'][number];

interface ConsentRowProps {
  consent: PortalConsent;
  isSelected: boolean;
  onOpen: () => void;
}

interface ConsentDetailCardProps {
  registrationId: string;
  participantId: string;
  consent: PortalConsent;
}

const TILES = {
  signed: { tone: 'success', Icon: CheckIcon },
  unsigned: { tone: 'warning', Icon: FileSignatureIcon },
  withdrawn: { tone: 'neutral', Icon: UndoIcon },
} as const;

// A selectable Consent item in the list/rail: icon tile, title, state/date and signed PDF link.
export function ConsentRow({ consent, isSelected, onOpen }: ConsentRowProps) {
  const { t } = useTranslation('portal');
  const { tone, Icon } = TILES[consent.state];

  return (
    <Card
      className={cn(
        'relative gap-3 px-4 py-3.5 transition-colors hover:bg-muted',
        isSelected && 'border-brand bg-brand-soft/45 ring-1 ring-brand/40',
      )}
    >
      <div className="flex items-center gap-3">
        <IconTile tone={tone} className="size-10 rounded-full [&>svg]:size-5">
          <Icon />
        </IconTile>
        <div className="flex min-h-11 min-w-0 flex-1 flex-col justify-center leading-snug">
          <h2 className="font-sans text-base font-bold tracking-normal">
            {/* Its area covers the whole row, so the row opens on a tap anywhere outside its links. */}
            <button
              type="button"
              aria-pressed={isSelected}
              onClick={onOpen}
              className="cursor-pointer text-left outline-none after:absolute after:inset-0 after:rounded-3xl focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-ring"
            >
              {consent.title}
            </button>
          </h2>
          <span className="text-[13px] text-muted-foreground">
            {consent.state === 'unsigned' || consent.signedAt === null
              ? t('consents.unsigned')
              : consent.state === 'withdrawn'
                ? t('consents.withdrawn')
                : t('consents.signedOn', { date: czechDateTime(consent.signedAt) })}
          </span>
        </div>
        {consent.signedPdf === null ? null : (
          <a
            href={consent.signedPdf.url}
            target="_blank"
            rel="noreferrer"
            aria-label={t('consents.signedPdf')}
            className="relative flex min-h-11 items-center px-3 text-sm font-bold underline-offset-4 hover:underline"
          >
            {t('consents.pdf')}
          </a>
        )}
      </div>
    </Card>
  );
}

// One Consent opened in full: title and signing form.
export function ConsentDetailCard({ registrationId, participantId, consent }: ConsentDetailCardProps) {
  return (
    <Card className="gap-4 px-4.5 py-5 sm:px-6 sm:py-6">
      <h2 className="text-heading break-words">{consent.title}</h2>
      <ConsentSignForm
        key={`${participantId}-${consent.consentId}`}
        params={{ registrationId, participantId, consentId: consent.consentId }}
      />
    </Card>
  );
}
