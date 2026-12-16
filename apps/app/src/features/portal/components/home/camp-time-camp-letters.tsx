import { Link } from '@tanstack/react-router';
import { ChevronRightIcon, MailIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import {
  campLetterWindowStateOf,
  turnusDeliveryDatesOf,
  type PortalCampLettersParticipant,
} from '@repo/schema/camp-letters';
import type { GuardianRegistration } from '@repo/schema/portal';

import { IconTile } from '@/components/icon-tile';
import { buttonVariants } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { usePortalCampLettersQuery } from '@/features/portal/api/portal.queries';
import { cn } from '@/lib/utils';

interface CampTimeCampLettersProps {
  registration: GuardianRegistration;
}

interface PreCampLettersCardProps {
  registration: GuardianRegistration;
  now: Date;
}

interface ParticipantDotsListProps {
  registration: GuardianRegistration;
  participantsData: readonly PortalCampLettersParticipant[] | undefined;
}

interface ChildDotsRowProps {
  registrationId: string;
  participantId: string;
  firstName: string;
  showChildName: boolean;
  turnusDates: readonly string[];
  scheduledDates: ReadonlySet<string>;
}

function ChildDotsRow({
  registrationId,
  participantId,
  firstName,
  showChildName,
  turnusDates,
  scheduledDates,
}: ChildDotsRowProps) {
  const { t } = useTranslation('portal');
  const count = scheduledDates.size;

  return (
    <Link
      to="/organisation/portal/$registrationId/posta"
      params={{ registrationId }}
      search={{ dite: participantId }}
      className="flex items-center justify-between gap-3 rounded-2xl border border-border-subtle bg-muted px-3.5 py-3 transition-colors hover:bg-muted/80"
    >
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {showChildName ? <span className="text-sm font-semibold text-foreground">{firstName}</span> : null}
          <span className="text-xs text-muted-foreground">
            {count === 0 ? t('campLetters.card.empty') : t('campLetters.card.scheduledCount', { count })}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5" aria-hidden="true">
          {turnusDates.map((date) => (
            <span
              key={date}
              className={cn(
                'size-2.5 rounded-full transition-colors',
                scheduledDates.has(date) ? 'bg-brand' : 'bg-border',
              )}
            />
          ))}
        </div>
      </div>
      <ChevronRightIcon aria-hidden="true" className="size-4 shrink-0 text-subtle-foreground" />
    </Link>
  );
}

function ParticipantDotsList({ registration, participantsData }: ParticipantDotsListProps) {
  const turnusDates = turnusDeliveryDatesOf(registration.turnus);
  const registeredParticipants = registration.participants.filter(({ status }) => status === 'registered');
  const showChildName = registeredParticipants.length > 1;
  const byId = new Map((participantsData ?? []).map((participant) => [participant.id, participant]));

  return (
    <div className="flex flex-col gap-2">
      {registeredParticipants.map((participant) => {
        const detail = byId.get(participant.id);
        const scheduledDates = new Set<string>([
          ...(detail?.takenDates ?? []),
          ...(detail?.ownLetters.map((letter) => letter.targetDeliveryDate) ?? []),
        ]);

        return (
          <ChildDotsRow
            key={participant.id}
            registrationId={registration.id}
            participantId={participant.id}
            firstName={participant.firstName}
            showChildName={showChildName}
            turnusDates={turnusDates}
            scheduledDates={scheduledDates}
          />
        );
      })}
    </div>
  );
}

// Inline block inside CampTimeCard on Portal Home: shows visual calendar dots per Registered child
// across the Turnus days and jumps straight into Táborová pošta.
export function CampTimeCampLetters({ registration }: CampTimeCampLettersProps) {
  const { t } = useTranslation('portal');
  const enabled = registration.camp.campLetters;
  const query = usePortalCampLettersQuery(registration.id, enabled);

  if (!enabled) {
    return null;
  }

  return (
    <section className="flex flex-col gap-2.5 border-t border-border-subtle pt-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <MailIcon aria-hidden="true" className="size-4 shrink-0 text-brand-text" />
          <h4 className="font-sans text-sm font-semibold text-foreground">{t('campLetters.card.title')}</h4>
        </div>
        <Link
          to="/organisation/portal/$registrationId/posta"
          params={{ registrationId: registration.id }}
          className={buttonVariants({ variant: 'brand', size: 'sm', className: 'h-9 px-3.5' })}
        >
          {t('campLetters.card.open')}
        </Link>
      </div>

      <ParticipantDotsList registration={registration} participantsData={query.data?.participants} />
    </section>
  );
}

// Standalone pre-camp card shown during the 14-day pre-camp letter window before Camp-time mode begins.
export function PreCampLettersCard({ registration, now }: PreCampLettersCardProps) {
  const { t } = useTranslation('portal');
  const hasRegistered = registration.participants.some(({ status }) => status === 'registered');
  const windowOpen = campLetterWindowStateOf(registration.turnus, now) === 'open';
  const enabled = registration.camp.campLetters && hasRegistered && windowOpen;
  const query = usePortalCampLettersQuery(registration.id, enabled);

  if (!enabled) {
    return null;
  }

  return (
    <Card className="gap-4">
      <div className="flex items-start gap-3.5">
        <IconTile tone="brand">
          <MailIcon />
        </IconTile>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <h3 className="text-heading">{t('campLetters.card.title')}</h3>
          <p className="text-sm text-muted-foreground">{t('campLetters.subtitle')}</p>
        </div>
      </div>

      <ParticipantDotsList registration={registration} participantsData={query.data?.participants} />

      <div>
        <Link
          to="/organisation/portal/$registrationId/posta"
          params={{ registrationId: registration.id }}
          className={buttonVariants({ variant: 'brand', size: 'sm', className: 'h-11 px-4' })}
        >
          {t('campLetters.card.open')}
        </Link>
      </div>
    </Card>
  );
}
