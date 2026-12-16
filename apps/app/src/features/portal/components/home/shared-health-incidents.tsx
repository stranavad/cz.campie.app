import { HeartPulseIcon, MailIcon, PhoneIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { GuardianHealthIncident } from '@repo/schema/health';
import type { GuardianRegistration } from '@repo/schema/portal';
import { czechDateTime } from '@repo/schema/shared';

import { IconTile } from '@/components/icon-tile';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useGuardianHealthIncidentsQuery } from '@/features/portal/api/portal.queries';

interface SharedHealthIncidentsProps {
  registration: GuardianRegistration;
}

interface IncidentListProps {
  incidents: readonly GuardianHealthIncident[];
  participants: GuardianRegistration['participants'];
}

function SharedIncidentItems({ incidents, participants }: IncidentListProps) {
  const showChildName = participants.length > 1;
  const participantById = new Map(participants.map((participant) => [participant.id, participant.firstName]));

  return (
    <ul className="flex flex-col gap-2.5">
      {incidents.map((incident) => {
        const childName = participantById.get(incident.participantId);

        return (
          <li
            key={incident.id}
            className="flex flex-col gap-1.5 rounded-2xl border border-border-subtle bg-muted px-3.5 py-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              {showChildName && childName !== undefined ? <Badge variant="neutral">{childName}</Badge> : null}
              <time dateTime={incident.occurredAt} className="text-xs font-medium text-muted-foreground">
                {czechDateTime(incident.occurredAt)}
              </time>
            </div>
            <p className="text-sm leading-relaxed wrap-anywhere whitespace-pre-wrap text-foreground">
              {incident.guardianDescription}
            </p>
          </li>
        );
      })}
    </ul>
  );
}

// Inline block inside CampTimeCard on Portal Home: surfaces shared Health incidents prominently while camp
// is running (the parent card already provides the one-tap Camp phone/email contact buttons).
export function CampTimeHealthIncidents({ registration }: SharedHealthIncidentsProps) {
  const { t } = useTranslation('portal');
  const query = useGuardianHealthIncidentsQuery(registration.id, registration.camp.campHealthLog);
  const incidents = query.data ?? [];

  if (incidents.length === 0) {
    return null;
  }

  return (
    <section className="flex flex-col gap-2.5 border-t border-border-subtle pt-3.5">
      <div className="flex items-center gap-2">
        <HeartPulseIcon aria-hidden="true" className="size-4 shrink-0 text-brand-text" />
        <h4 className="font-sans text-sm font-semibold text-foreground">{t('healthIncidents.title')}</h4>
      </div>
      <SharedIncidentItems incidents={incidents} participants={registration.participants} />
    </section>
  );
}

// Standalone card on Registration detail (and outside Camp-time mode when shared incidents exist), paired
// with a calm one-tap Camp contact phone button.
export function SharedHealthIncidentsCard({ registration }: SharedHealthIncidentsProps) {
  const { t } = useTranslation('portal');
  const query = useGuardianHealthIncidentsQuery(registration.id, registration.camp.campHealthLog);
  const incidents = query.data ?? [];

  if (incidents.length === 0) {
    return null;
  }

  return (
    <Card className="gap-4">
      <div className="flex items-start gap-3.5">
        <IconTile tone="brand">
          <HeartPulseIcon />
        </IconTile>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <h3 className="text-heading">{t('healthIncidents.title')}</h3>
          <p className="text-sm text-muted-foreground">{t('healthIncidents.subtitle')}</p>
        </div>
      </div>
      <SharedIncidentItems incidents={incidents} participants={registration.participants} />
      <div className="flex flex-wrap gap-2 pt-0.5">
        {registration.camp.contactPhone === null ? null : (
          <a
            href={`tel:${registration.camp.contactPhone}`}
            className={buttonVariants({ variant: 'outline', size: 'sm', className: 'h-11 px-4' })}
          >
            <PhoneIcon aria-hidden="true" />
            {t('healthIncidents.callCampPhone', { phone: registration.camp.contactPhone })}
          </a>
        )}
        <a
          href={`mailto:${registration.camp.contactEmail}`}
          className={buttonVariants({ variant: 'outline', size: 'sm', className: 'h-11 px-4' })}
        >
          <MailIcon aria-hidden="true" />
          {t('writeCamp')}
        </a>
      </div>
    </Card>
  );
}
